# Joey Booth Dashboard - Deployment Guide

Deploy the Joey Booth Dashboard to AWS using S3 + CloudFront for static hosting.

## Architecture

```
┌──────────────┐     ┌─────────────────┐     ┌──────────────┐
│   Browser    │────▶│   CloudFront    │────▶│  S3 Bucket   │
│              │     │   (HTTPS CDN)   │     │(static files)│
└──────────────┘     └─────────────────┘     └──────────────┘
                              │
                              ▼
                     ┌─────────────────┐
                     │  API Gateway    │
                     │  + Lambda       │
                     │  + DynamoDB     │
                     └─────────────────┘
```

**Benefits:**
- Global CDN with low latency
- Automatic HTTPS
- ~$1-3/month (vs ~$36/month for ECS)
- Zero server maintenance

## Prerequisites

- **AWS CLI** configured (`aws configure --profile joey-booth`)
- **Terraform** >= 5.0
- **Node.js** >= 18

## Quick Start

### 1. Deploy Infrastructure

```bash
cd infrastructure
terraform init
terraform apply
```

This creates:
- S3 bucket for static files
- CloudFront distribution with HTTPS
- Proper cache policies for React SPA

### 2. Deploy Frontend

**Windows (PowerShell):**
```powershell
.\scripts\deploy.ps1
```

**Linux/Mac:**
```bash
chmod +x scripts/deploy.sh
./scripts/deploy.sh
```

### 3. Access Dashboard

Get the URL:
```bash
cd infrastructure
terraform output dashboard_url
```

## Manual Deployment Steps

If you prefer to deploy manually:

```bash
# 1. Build the React app
cd frontend
npm ci
npm run build

# 2. Get bucket name from Terraform
cd ../infrastructure
BUCKET=$(terraform output -raw frontend_bucket_name)

# 3. Sync to S3
aws s3 sync ../frontend/build "s3://$BUCKET" --delete --profile joey-booth

# 4. Invalidate CloudFront cache
DIST_ID=$(terraform output -raw cloudfront_distribution_id)
aws cloudfront create-invalidation --distribution-id $DIST_ID --paths "/*" --profile joey-booth
```

## Terraform Outputs

| Output | Description |
|--------|-------------|
| `frontend_bucket_name` | S3 bucket for deployments |
| `cloudfront_distribution_id` | For cache invalidation |
| `cloudfront_domain` | CloudFront domain name |
| `dashboard_url` | Full HTTPS URL |

## Custom Domain (Optional)

To use a custom domain like `dashboard.yourdomain.com`:

1. **Request ACM Certificate** (must be in us-east-1 for CloudFront):
```bash
aws acm request-certificate \
    --domain-name dashboard.yourdomain.com \
    --validation-method DNS \
    --region us-east-1
```

2. **Add to frontend.tf:**
```hcl
resource "aws_cloudfront_distribution" "frontend" {
  # ... existing config ...

  aliases = ["dashboard.yourdomain.com"]

  viewer_certificate {
    acm_certificate_arn      = "arn:aws:acm:us-east-1:ACCOUNT:certificate/CERT-ID"
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}
```

3. **Add DNS record** pointing to CloudFront domain.

## Cost Breakdown

| Resource | Est. Cost/Month |
|----------|-----------------|
| S3 Storage | ~$0.02 (< 1GB) |
| S3 Requests | ~$0.10 |
| CloudFront | ~$1-2 (depending on traffic) |
| **Total** | **~$1-3/month** |

## Updating the Dashboard

After making changes to the frontend:

```powershell
# Windows
.\scripts\deploy.ps1

# Linux/Mac
./scripts/deploy.sh
```

The script will:
1. Build the React app
2. Upload to S3
3. Invalidate CloudFront cache

Changes propagate globally within 1-2 minutes.

## Troubleshooting

### "Access Denied" on S3

CloudFront needs time to associate with the bucket. Wait 5 minutes and try again.

### Old content showing

Invalidate the cache:
```bash
aws cloudfront create-invalidation \
    --distribution-id $(terraform output -raw cloudfront_distribution_id) \
    --paths "/*" \
    --profile joey-booth
```

### React Router 404s

The CloudFront config handles this by returning `index.html` for 404s. If issues persist, verify the custom error responses in `frontend.tf`.

## Local Development

```bash
cd frontend
npm install
npm start
```

Access at http://localhost:3000
