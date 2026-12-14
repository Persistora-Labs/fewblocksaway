# Optional (manage_dns = true): certificate, DNS records and SES identity in an existing
# Route 53 hosted zone. Everything is in us-east-1, which CloudFront and Cognito custom
# domains require for ACM certificates.

locals {
  # The certificate's names, known at plan time. The validation records are keyed by these
  # names, not by the certificate's domain_validation_options: those are unknown until the
  # certificate exists, and for_each keys must be known when planning.
  cert_domains = var.manage_dns ? [var.site_domain, "api.${var.site_domain}", "auth.${var.site_domain}"] : []
}

resource "aws_acm_certificate" "this" {
  count = var.manage_dns ? 1 : 0

  domain_name               = local.cert_domains[0]
  subject_alternative_names = slice(local.cert_domains, 1, length(local.cert_domains))
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "cert_validation" {
  for_each = toset(local.cert_domains)

  zone_id         = var.hosted_zone_id
  name            = one([for dvo in aws_acm_certificate.this[0].domain_validation_options : dvo.resource_record_name if dvo.domain_name == each.key])
  type            = one([for dvo in aws_acm_certificate.this[0].domain_validation_options : dvo.resource_record_type if dvo.domain_name == each.key])
  records         = [one([for dvo in aws_acm_certificate.this[0].domain_validation_options : dvo.resource_record_value if dvo.domain_name == each.key])]
  ttl             = 300
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "this" {
  count = var.manage_dns ? 1 : 0

  certificate_arn         = aws_acm_certificate.this[0].arn
  validation_record_fqdns = [for r in aws_route53_record.cert_validation : r.fqdn]
}

# ----- Site (CloudFront) ----------------------------------------------------------------------

resource "aws_route53_record" "site" {
  for_each = var.manage_dns ? toset(["A", "AAAA"]) : toset([])

  zone_id = var.hosted_zone_id
  name    = var.site_domain
  type    = each.value

  alias {
    name                   = aws_cloudfront_distribution.this.domain_name
    zone_id                = aws_cloudfront_distribution.this.hosted_zone_id
    evaluate_target_health = false
  }
}

# ----- API (regional API Gateway custom domain) -----------------------------------------------

resource "aws_route53_record" "api" {
  count = var.manage_dns ? 1 : 0

  zone_id = var.hosted_zone_id
  name    = local.api_custom_host
  type    = "A"

  alias {
    name                   = aws_apigatewayv2_domain_name.api[0].domain_name_configuration[0].target_domain_name
    zone_id                = aws_apigatewayv2_domain_name.api[0].domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }
}

# ----- Auth (Cognito custom domain, served by a Cognito-managed CloudFront distribution) ------

resource "aws_route53_record" "auth" {
  count = local.custom_auth_domain ? 1 : 0

  zone_id = var.hosted_zone_id
  name    = "auth.${var.site_domain}"
  type    = "A"

  alias {
    name                   = aws_cognito_user_pool_domain.custom[0].cloudfront_distribution
    zone_id                = aws_cognito_user_pool_domain.custom[0].cloudfront_distribution_zone_id
    evaluate_target_health = false
  }
}

# ----- SES domain identity with Easy DKIM -----------------------------------------------------

resource "aws_sesv2_email_identity" "domain" {
  count = local.ses_enabled ? 1 : 0

  email_identity = var.site_domain
}

resource "aws_route53_record" "dkim" {
  count = local.ses_enabled ? 3 : 0 # Easy DKIM always issues three tokens

  zone_id = var.hosted_zone_id
  name    = "${aws_sesv2_email_identity.domain[0].dkim_signing_attributes[0].tokens[count.index]}._domainkey.${var.site_domain}"
  type    = "CNAME"
  ttl     = 1800
  records = ["${aws_sesv2_email_identity.domain[0].dkim_signing_attributes[0].tokens[count.index]}.dkim.amazonses.com"]
}
