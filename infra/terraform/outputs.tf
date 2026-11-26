output "eks_east_endpoint" {
  value       = module.eks_east.cluster_endpoint
  description = "US-East-1 EKS Cluster Endpoint"
}

output "eks_west_endpoint" {
  value       = module.eks_west.cluster_endpoint
  description = "US-West-2 EKS Cluster Endpoint"
}

output "database_east_endpoint" {
  value       = module.data_east.db_endpoint
  description = "US-East-1 Primary Aurora Postgres Endpoint"
}

output "valkey_east_endpoint" {
  value       = module.data_east.valkey_endpoint
  description = "US-East-1 ElastiCache Valkey Primary Endpoint"
}
