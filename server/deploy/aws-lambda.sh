#!/usr/bin/env bash
# Deploy the Raysonic backend to AWS Lambda as a container image with a public Function URL.
#
# Needs: AWS CLI v2 logged in (aws configure / aws sso login), Docker running.
# Run from the server/ folder:   bash deploy/aws-lambda.sh
#
# Optional environment variables:
#   AWS_REGION      region to deploy to (default ap-southeast-2, Sydney: the only region
#                   this account's Free plan allows)
#   FUNCTION_NAME   Lambda function and ECR repo name (default raysonic-api)
#   MEMORY_MB       Lambda memory (default 512, the AWS Free plan's cap; the ONNX build peaks
#                   at ~465 MB. CPU scales with memory: 512 MB is ~0.3 vCPU, ~5 s a frame.
#                   The always-free 400,000 GB-seconds a month is ~217 hours at 512 MB)
#   DATABASE_URL    Postgres URL for data that survives cold starts (default: SQLite in /tmp,
#                   wiped whenever Lambda starts a fresh instance)
#   CORS_ORIGINS    allowed frontend origins (default *)
set -euo pipefail

REGION="${AWS_REGION:-ap-southeast-2}"
NAME="${FUNCTION_NAME:-raysonic-api}"
MEMORY="${MEMORY_MB:-512}"
ROLE_NAME="${NAME}-lambda-role"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$HERE"

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
REGISTRY="${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com"
IMAGE="${REGISTRY}/${NAME}:latest"
echo "Account ${ACCOUNT}, region ${REGION}, function ${NAME}"

# 1. ECR repository, keeping only the newest image so storage stays small
if ! aws ecr describe-repositories --repository-names "$NAME" --region "$REGION" >/dev/null 2>&1; then
  aws ecr create-repository --repository-name "$NAME" --region "$REGION" >/dev/null
  aws ecr put-lifecycle-policy --repository-name "$NAME" --region "$REGION" --lifecycle-policy-text \
    '{"rules":[{"rulePriority":1,"description":"keep newest image only","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":1},"action":{"type":"expire"}}]}' >/dev/null
  echo "Created ECR repository ${NAME}"
fi

# 2. Build and push the image (x86_64, no provenance manifest: Lambda rejects image indexes)
# Private Docker config for this run: the Windows credential store rejects ECR's long tokens
export DOCKER_CONFIG="$(mktemp -d)"
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
# Write the registry login into the file directly (no docker login), so no credential helper is used
aws ecr get-login-password --region "$REGION" | REGISTRY="$REGISTRY" CFG="$DOCKER_CONFIG/config.json" python -c "
import base64, json, os, sys
token = sys.stdin.read().strip()
auth = base64.b64encode(('AWS:' + token).encode()).decode()
json.dump({'auths': {os.environ['REGISTRY']: {'auth': auth}}}, open(os.environ['CFG'], 'w'))
"
docker build --platform linux/amd64 --provenance=false -f Dockerfile.lambda -t "$IMAGE" .
docker push "$IMAGE"

# 3. Execution role with CloudWatch Logs access
if ! aws iam get-role --role-name "$ROLE_NAME" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE_NAME" --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name "$ROLE_NAME" \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  echo "Created role ${ROLE_NAME}; waiting for it to propagate"
  sleep 12
fi
ROLE_ARN="$(aws iam get-role --role-name "$ROLE_NAME" --query Role.Arn --output text)"

# 4. Environment: secrets come from server/.env and a SECRET_KEY kept in .env.lambda
#    (generated once, so logins survive redeploys)
read_env() { grep -E "^$1=" "$2" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '\r' || true; }
[ -f .env.lambda ] || printf 'SECRET_KEY=%s\n' "$(python -c 'import secrets;print(secrets.token_urlsafe(48))')" > .env.lambda
SECRET_KEY="$(read_env SECRET_KEY .env.lambda)"
GEMINI_API_KEY="$(read_env GEMINI_API_KEY .env)"
ENV_JSON="$(SECRET_KEY="$SECRET_KEY" GEMINI_API_KEY="$GEMINI_API_KEY" python - <<'PY'
import json, os
v = {
    "ENABLE_WEBSOCKET": "false",
    "SECRET_KEY": os.environ["SECRET_KEY"],
    "DATABASE_URL": os.environ.get("DATABASE_URL") or "sqlite:////tmp/user_data.db",
    "CORS_ORIGINS": os.environ.get("CORS_ORIGINS") or "*",
}
if os.environ.get("GEMINI_API_KEY"):
    v["GEMINI_API_KEY"] = os.environ["GEMINI_API_KEY"]
print(json.dumps({"Variables": v}))
PY
)"

# 5. Create or update the function
if aws lambda get-function --function-name "$NAME" --region "$REGION" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$NAME" --image-uri "$IMAGE" --region "$REGION" >/dev/null
  aws lambda wait function-updated --function-name "$NAME" --region "$REGION"
  aws lambda update-function-configuration --function-name "$NAME" --region "$REGION" \
    --memory-size "$MEMORY" --timeout 90 --environment "$ENV_JSON" >/dev/null
  echo "Updated function ${NAME}"
else
  aws lambda create-function --function-name "$NAME" --region "$REGION" \
    --package-type Image --code ImageUri="$IMAGE" --role "$ROLE_ARN" \
    --architectures x86_64 --memory-size "$MEMORY" --timeout 90 \
    --environment "$ENV_JSON" >/dev/null
  echo "Created function ${NAME}"
fi
aws lambda wait function-active-v2 --function-name "$NAME" --region "$REGION"
aws lambda wait function-updated --function-name "$NAME" --region "$REGION"

# 6. Public Function URL (CORS is handled by FastAPI, so none is set here)
if ! aws lambda get-function-url-config --function-name "$NAME" --region "$REGION" >/dev/null 2>&1; then
  aws lambda create-function-url-config --function-name "$NAME" --auth-type NONE --region "$REGION" >/dev/null
  aws lambda add-permission --function-name "$NAME" --region "$REGION" \
    --statement-id public-url --action lambda:InvokeFunctionUrl \
    --principal "*" --function-url-auth-type NONE >/dev/null
  aws lambda add-permission --function-name "$NAME" --region "$REGION" \
    --statement-id public-url-invoke --action lambda:InvokeFunction \
    --principal "*" --invoked-via-function-url >/dev/null 2>&1 || true
fi
URL="$(aws lambda get-function-url-config --function-name "$NAME" --region "$REGION" --query FunctionUrl --output text)"

echo
echo "Backend URL: ${URL}"
echo "First call loads the model (cold start, about 10-30 s):"
curl -s --max-time 120 "${URL%/}/health" || true
echo
echo "Frontend: set VITE_API_URL=${URL%/} and VITE_DETECT_TRANSPORT=http, then rebuild."
