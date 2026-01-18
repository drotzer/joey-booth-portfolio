#!/bin/bash
# =============================================================================
# Deploy Joey Booth Dashboard to S3 + CloudFront
# =============================================================================
set -e

# Configuration
AWS_REGION="${AWS_REGION:-us-east-1}"
AWS_PROFILE="${AWS_PROFILE:-joey-booth}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "============================================"
echo "Joey Booth Dashboard - S3 Deployment"
echo "============================================"

# Get bucket name and distribution ID from Terraform
cd "$PROJECT_DIR/infrastructure"

BUCKET_NAME=$(terraform output -raw frontend_bucket_name 2>/dev/null) || {
    echo "Error: Could not get Terraform outputs. Run 'terraform apply' first."
    exit 1
}

DISTRIBUTION_ID=$(terraform output -raw cloudfront_distribution_id 2>/dev/null) || {
    echo "Error: Could not get CloudFront distribution ID."
    exit 1
}

echo "S3 Bucket:      $BUCKET_NAME"
echo "CloudFront ID:  $DISTRIBUTION_ID"
echo "AWS Region:     $AWS_REGION"
echo "AWS Profile:    $AWS_PROFILE"
echo "============================================"

# Step 1: Build the React app
echo ""
echo "[1/3] Building React application..."
cd "$PROJECT_DIR/frontend"

npm ci --silent
npm run build

echo "Build completed successfully"

# Step 2: Sync to S3
echo ""
echo "[2/3] Uploading to S3..."

# Sync build folder to S3
aws s3 sync build/ "s3://$BUCKET_NAME" \
    --delete \
    --region "$AWS_REGION" \
    --profile "$AWS_PROFILE"

# Set cache headers for static assets
aws s3 cp "s3://$BUCKET_NAME/static" "s3://$BUCKET_NAME/static" \
    --recursive \
    --metadata-directive REPLACE \
    --cache-control "max-age=31536000,public,immutable" \
    --region "$AWS_REGION" \
    --profile "$AWS_PROFILE"

# Set no-cache for index.html
aws s3 cp "s3://$BUCKET_NAME/index.html" "s3://$BUCKET_NAME/index.html" \
    --metadata-directive REPLACE \
    --cache-control "no-cache,no-store,must-revalidate" \
    --content-type "text/html" \
    --region "$AWS_REGION" \
    --profile "$AWS_PROFILE"

echo "Upload completed successfully"

# Step 3: Invalidate CloudFront cache
echo ""
echo "[3/3] Invalidating CloudFront cache..."

INVALIDATION_ID=$(aws cloudfront create-invalidation \
    --distribution-id "$DISTRIBUTION_ID" \
    --paths "/*" \
    --profile "$AWS_PROFILE" \
    --query 'Invalidation.Id' \
    --output text)

echo "Invalidation created: $INVALIDATION_ID"

# Get the dashboard URL
cd "$PROJECT_DIR/infrastructure"
DASHBOARD_URL=$(terraform output -raw dashboard_url 2>/dev/null)

echo ""
echo "============================================"
echo "DEPLOYMENT COMPLETE!"
echo "============================================"
echo ""
echo "Dashboard URL: $DASHBOARD_URL"
echo ""
echo "Note: CloudFront cache invalidation may take 1-2 minutes to propagate."
echo ""
