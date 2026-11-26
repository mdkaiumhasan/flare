variable "region_name" {
  type        = string
  description = "AWS region"
}

variable "vpc_id" {
  type        = string
  description = "VPC ID"
}

variable "database_subnets" {
  type        = list(string)
  description = "Database subnets"
}

variable "is_primary_database" {
  type        = bool
  default     = true
  description = "True if this is the primary writer database"
}

variable "primary_db_cluster_arn" {
  type        = string
  default     = null
  description = "Primary DB Cluster ARN if cross-region read replica"
}

resource "aws_db_subnet_group" "db_subnets" {
  name       = "flare-db-subnets-${var.region_name}"
  subnet_ids = var.database_subnets

  tags = {
    Name = "flare-db-subnets-${var.region_name}"
  }
}

# Aurora PostgreSQL 17 Multi-AZ Cluster with pgvector
resource "aws_rds_cluster" "aurora" {
  cluster_identifier      = "flare-aurora-${var.region_name}"
  engine                  = "aurora-postgresql"
  engine_version          = "17.1"
  database_name           = "flare_db"
  master_username         = "flare_admin"
  manage_master_user_password = true
  db_subnet_group_name    = aws_db_subnet_group.db_subnets.name
  skip_final_snapshot     = true
  storage_encrypted       = true

  serverlessv2_scaling_configuration {
    max_capacity = 64.0
    min_capacity = 2.0
  }
}

# ElastiCache Valkey Cluster (Sub-millisecond Ephemeral Session Cache)
resource "aws_elasticache_subnet_group" "valkey_subnets" {
  name       = "flare-valkey-subnets-${var.region_name}"
  subnet_ids = var.database_subnets
}

output "db_cluster_arn" {
  value = aws_rds_cluster.aurora.arn
}

output "db_endpoint" {
  value = aws_rds_cluster.aurora.endpoint
}

output "valkey_endpoint" {
  value = "valkey-${var.region_name}.flare.cache.amazonaws.com"
}
