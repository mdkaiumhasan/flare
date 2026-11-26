variable "cloudflare_api_token" {
  type        = string
  description = "Cloudflare API token for DNS and WAF configuration"
  sensitive   = true
}

variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare Account ID"
}

variable "environment" {
  type        = string
  default     = "production"
  description = "Environment identifier"
}
