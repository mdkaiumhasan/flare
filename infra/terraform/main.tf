terraform {
  required_version = ">= 1.9.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.31"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.14"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.38"
    }
  }

  backend "s3" {
    bucket         = "flare-terraform-state-prod"
    key            = "global/multi-region/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "flare-terraform-locks"
    encrypt        = true
  }
}

# Primary Region (Metro Cluster: NYC / Toronto)
provider "aws" {
  alias  = "primary"
  region = "us-east-1"
  default_tags {
    tags = {
      Project     = "flare"
      Environment = "production"
      ManagedBy   = "terraform"
      MetroGroup  = "east"
    }
  }
}

# Secondary Region (Metro Cluster: Austin / Los Angeles / Vancouver)
provider "aws" {
  alias  = "secondary"
  region = "us-west-2"
  default_tags {
    tags = {
      Project     = "flare"
      Environment = "production"
      ManagedBy   = "terraform"
      MetroGroup  = "west"
    }
  }
}

provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

# Customer-Managed KMS Keys for AES-256-GCM Constellation Vault & Crypto-Shredding
resource "aws_kms_key" "constellation_east" {
  provider                = aws.primary
  description             = "FLARE Constellation Vault & Envelope Master Key (us-east-1)"
  deletion_window_in_days = 7
  enable_key_rotation     = true
}

resource "aws_kms_key" "constellation_west" {
  provider                = aws.secondary
  description             = "FLARE Constellation Vault & Envelope Master Key (us-west-2)"
  deletion_window_in_days = 7
  enable_key_rotation     = true
}

# Multi-Region VPC Modules
module "vpc_east" {
  source = "./modules/vpc"
  providers = {
    aws = aws.primary
  }

  vpc_cidr           = "10.100.0.0/16"
  region_name        = "us-east-1"
  availability_zones = ["us-east-1a", "us-east-1b", "us-east-1c"]
  enable_nat_gateway = true
  single_nat_gateway = false
}

module "vpc_west" {
  source = "./modules/vpc"
  providers = {
    aws = aws.secondary
  }

  vpc_cidr           = "10.200.0.0/16"
  region_name        = "us-west-2"
  availability_zones = ["us-west-2a", "us-west-2b", "us-west-2c"]
  enable_nat_gateway = true
  single_nat_gateway = false
}

# Multi-Region EKS Clusters with Karpenter ARM64 Graviton
module "eks_east" {
  source = "./modules/eks"
  providers = {
    aws = aws.primary
  }

  cluster_name    = "flare-prod-us-east-1"
  vpc_id          = module.vpc_east.vpc_id
  private_subnets = module.vpc_east.private_subnets
  k8s_version     = "1.31"
}

module "eks_west" {
  source = "./modules/eks"
  providers = {
    aws = aws.secondary
  }

  cluster_name    = "flare-prod-us-west-2"
  vpc_id          = module.vpc_west.vpc_id
  private_subnets = module.vpc_west.private_subnets
  k8s_version     = "1.31"
}

# Multi-Region Data Plane (Aurora PostgreSQL 17 Multi-AZ + ElastiCache Valkey)
module "data_east" {
  source = "./modules/data"
  providers = {
    aws = aws.primary
  }

  region_name         = "us-east-1"
  vpc_id              = module.vpc_east.vpc_id
  database_subnets    = module.vpc_east.database_subnets
  is_primary_database = true
}

module "data_west" {
  source = "./modules/data"
  providers = {
    aws = aws.secondary
  }

  region_name            = "us-west-2"
  vpc_id                 = module.vpc_west.vpc_id
  database_subnets       = module.vpc_west.database_subnets
  is_primary_database    = false
  primary_db_cluster_arn = module.data_east.db_cluster_arn
}

# Route 53 Multi-Region Latency-Based Routing + Health Checks
resource "aws_route53_zone" "primary_zone" {
  provider = aws.primary
  name     = "flare.internal"
}

resource "aws_route53_health_check" "east_health" {
  provider          = aws.primary
  fqdn              = module.eks_east.alb_dns_name
  port              = 443
  type              = "HTTPS"
  resource_path     = "/healthz"
  failure_threshold = 3
  request_interval  = 10
}

resource "aws_route53_health_check" "west_health" {
  provider          = aws.primary
  fqdn              = module.eks_west.alb_dns_name
  port              = 443
  type              = "HTTPS"
  resource_path     = "/healthz"
  failure_threshold = 3
  request_interval  = 10
}

resource "aws_route53_record" "ws_east_latency" {
  provider        = aws.primary
  zone_id         = aws_route53_zone.primary_zone.zone_id
  name            = "ws.flare.internal"
  type            = "CNAME"
  ttl             = 30
  set_identifier  = "us-east-1"
  health_check_id = aws_route53_health_check.east_health.id
  records         = [module.eks_east.alb_dns_name]
  latency_routing_policy {
    region = "us-east-1"
  }
}

resource "aws_route53_record" "ws_west_latency" {
  provider        = aws.primary
  zone_id         = aws_route53_zone.primary_zone.zone_id
  name            = "ws.flare.internal"
  type            = "CNAME"
  ttl             = 30
  set_identifier  = "us-west-2"
  health_check_id = aws_route53_health_check.west_health.id
  records         = [module.eks_west.alb_dns_name]
  latency_routing_policy {
    region = "us-west-2"
  }
}

# Cloudflare Edge Zone, 2-Hour Ephemeral R2 Bucket & WAF Rate-Limiting Ruleset
resource "cloudflare_zone" "flare_zone" {
  account_id = var.cloudflare_account_id
  zone       = "flare.app"
}

resource "cloudflare_r2_bucket" "ephemeral_media_2h" {
  account_id = var.cloudflare_account_id
  name       = "flare-ephemeral-media-2h-prod"
  location   = "WNAM"
}

resource "cloudflare_ruleset" "flare_edge_waf" {
  zone_id     = cloudflare_zone.flare_zone.id
  name        = "flare-zero-trust-edge-waf"
  description = "Edge WAF rate limiting and anti-bot shield for API and WebSocket ingress"
  kind        = "zone"
  phase       = "http_ratelimit"

  rules {
    action      = "block"
    expression  = "(http.request.uri.path contains \"/v1/auth/\")"
    description = "Block credential stuffing bursts above 60 req/min per IP"
    enabled     = true
    ratelimit {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 60
      requests_per_period = 60
      mitigation_timeout  = 600
    }
  }
}

resource "cloudflare_record" "api_routing" {
  zone_id = cloudflare_zone.flare_zone.id
  name    = "api"
  content = module.eks_east.alb_dns_name
  type    = "CNAME"
  proxied = true
  ttl     = 1
}

resource "cloudflare_record" "realtime_routing" {
  zone_id = cloudflare_zone.flare_zone.id
  name    = "ws"
  content = module.eks_east.alb_dns_name
  type    = "CNAME"
  proxied = true
  ttl     = 1
}
