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

resource "aws_security_group" "data_sg" {
  name        = "flare-data-sg-${var.region_name}"
  description = "Zero-trust security group for Aurora Postgres 17 and ElastiCache Valkey"
  vpc_id      = var.vpc_id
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
  cluster_identifier            = "flare-aurora-${var.region_name}"
  engine                        = "aurora-postgresql"
  engine_version                = "17.1"
  database_name                 = var.is_primary_database ? "flare_enterprise" : null
  master_username               = var.is_primary_database ? "flare_admin" : null
  manage_master_user_password   = var.is_primary_database ? true : null
  replication_source_identifier = var.is_primary_database ? null : var.primary_db_cluster_arn
  db_subnet_group_name          = aws_db_subnet_group.db_subnets.name
  vpc_security_group_ids        = [aws_security_group.data_sg.id]
  skip_final_snapshot           = false
  final_snapshot_identifier     = "flare-aurora-${var.region_name}-final"
  storage_encrypted             = true

  serverlessv2_scaling_configuration {
    max_capacity = 64.0
    min_capacity = 2.0
  }
}

resource "aws_rds_cluster_instance" "aurora_instances" {
  count              = 2
  identifier         = "flare-aurora-${var.region_name}-${count.index}"
  cluster_identifier = aws_rds_cluster.aurora.id
  instance_class     = "db.serverless"
  engine             = aws_rds_cluster.aurora.engine
  engine_version     = aws_rds_cluster.aurora.engine_version
}

# ElastiCache Valkey 8.0 Cluster (Sub-millisecond Ephemeral Session & Pod Stream Cache)
resource "aws_elasticache_subnet_group" "valkey_subnets" {
  name       = "flare-valkey-subnets-${var.region_name}"
  subnet_ids = var.database_subnets
}

resource "aws_elasticache_replication_group" "valkey" {
  replication_group_id       = "flare-valkey-${var.region_name}"
  description                = "FLARE Valkey 8.0 Ephemeral L2 Pod & Session Cluster"
  engine                     = "valkey"
  engine_version             = "8.0"
  node_type                  = "cache.r7g.large"
  num_cache_clusters         = 2
  port                       = 6379
  subnet_group_name          = aws_elasticache_subnet_group.valkey_subnets.name
  security_group_ids         = [aws_security_group.data_sg.id]
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  automatic_failover_enabled = true
}

output "db_cluster_arn" {
  value = aws_rds_cluster.aurora.arn
}

output "db_endpoint" {
  value = aws_rds_cluster.aurora.endpoint
}

output "valkey_endpoint" {
  value = aws_elasticache_replication_group.valkey.primary_endpoint_address
}
