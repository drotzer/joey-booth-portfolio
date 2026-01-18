# =============================================================================
# Deploy Joey Booth Dashboard to S3 + CloudFront
# =============================================================================
$ErrorActionPreference = "Stop"

# Configuration
$AWS_REGION = if ($env:AWS_REGION) { $env:AWS_REGION } else { "us-east-1" }
$AWS_PROFILE = if ($env:AWS_PROFILE) { $env:AWS_PROFILE } else { "joey-booth" }

# Get bucket name and distribution ID from Terraform
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "Joey Booth Dashboard - S3 Deployment" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan

# Change to infrastructure directory to get Terraform outputs
Push-Location "$PSScriptRoot\..\infrastructure"

try {
    $BUCKET_NAME = terraform output -raw frontend_bucket_name 2>$null
    $DISTRIBUTION_ID = terraform output -raw cloudfront_distribution_id 2>$null
} catch {
    Write-Host "Error: Could not get Terraform outputs. Run 'terraform apply' first." -ForegroundColor Red
    Pop-Location
    exit 1
}

Pop-Location

if (-not $BUCKET_NAME -or -not $DISTRIBUTION_ID) {
    Write-Host "Error: Could not get bucket name or distribution ID from Terraform." -ForegroundColor Red
    Write-Host "Make sure you've run 'terraform apply' in the infrastructure directory." -ForegroundColor Yellow
    exit 1
}

Write-Host "S3 Bucket:      $BUCKET_NAME"
Write-Host "CloudFront ID:  $DISTRIBUTION_ID"
Write-Host "AWS Region:     $AWS_REGION"
Write-Host "AWS Profile:    $AWS_PROFILE"
Write-Host "============================================" -ForegroundColor Cyan

# Step 1: Build the React app
Write-Host ""
Write-Host "[1/3] Building React application..." -ForegroundColor Yellow
Push-Location "$PSScriptRoot\..\frontend"

npm ci --silent
npm run build

if ($LASTEXITCODE -ne 0) {
    Write-Host "Build failed!" -ForegroundColor Red
    Pop-Location
    exit 1
}

Pop-Location
Write-Host "Build completed successfully" -ForegroundColor Green

# Step 2: Sync to S3
Write-Host ""
Write-Host "[2/3] Uploading to S3..." -ForegroundColor Yellow

# Sync build folder to S3
aws s3 sync "$PSScriptRoot\..\frontend\build" "s3://$BUCKET_NAME" `
    --delete `
    --region $AWS_REGION `
    --profile $AWS_PROFILE

# Set cache headers for static assets
aws s3 cp "s3://$BUCKET_NAME/static" "s3://$BUCKET_NAME/static" `
    --recursive `
    --metadata-directive REPLACE `
    --cache-control "max-age=31536000,public,immutable" `
    --region $AWS_REGION `
    --profile $AWS_PROFILE

# Set no-cache for index.html
aws s3 cp "s3://$BUCKET_NAME/index.html" "s3://$BUCKET_NAME/index.html" `
    --metadata-directive REPLACE `
    --cache-control "no-cache,no-store,must-revalidate" `
    --content-type "text/html" `
    --region $AWS_REGION `
    --profile $AWS_PROFILE

Write-Host "Upload completed successfully" -ForegroundColor Green

# Step 3: Invalidate CloudFront cache
Write-Host ""
Write-Host "[3/3] Invalidating CloudFront cache..." -ForegroundColor Yellow

$invalidation = aws cloudfront create-invalidation `
    --distribution-id $DISTRIBUTION_ID `
    --paths "/*" `
    --profile $AWS_PROFILE `
    --output json | ConvertFrom-Json

Write-Host "Invalidation created: $($invalidation.Invalidation.Id)" -ForegroundColor Green

# Get the dashboard URL
Push-Location "$PSScriptRoot\..\infrastructure"
$DASHBOARD_URL = terraform output -raw dashboard_url 2>$null
Pop-Location

Write-Host ""
Write-Host "============================================" -ForegroundColor Green
Write-Host "DEPLOYMENT COMPLETE!" -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Green
Write-Host ""
Write-Host "Dashboard URL: $DASHBOARD_URL"
Write-Host ""
Write-Host "Note: CloudFront cache invalidation may take 1-2 minutes to propagate."
Write-Host ""
