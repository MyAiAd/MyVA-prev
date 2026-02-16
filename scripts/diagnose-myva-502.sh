#!/usr/bin/env bash

#############################################
# MyVA 502 Diagnostic Tool
# Server: 100.89.244.111 (Tailscale)
# Path:   /srv/MyVA
#############################################

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# MyVA domains and server
MAIN_DOMAIN="myva.click"
API_DOMAIN="api.myva.click"
SERVER_IP="100.89.244.111"
APP_PATH="/srv/MyVA"
KOKORO_PATH="/srv/MyVA/kokoro"

echo -e "${BLUE}🔍 MyVA 502 Diagnostic Tool${NC}"
echo "=========================================="
echo ""
echo "Domains:"
echo "  Main: https://$MAIN_DOMAIN"
echo "  API:  https://$API_DOMAIN"
echo "  IP:   $SERVER_IP (Tailscale)"
echo ""
echo "=========================================="
echo ""

# Test 1: Check main site
echo -e "${YELLOW}[1/6] Testing main site (myva.click)...${NC}"
MAIN_STATUS=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 https://$MAIN_DOMAIN)
if [ "$MAIN_STATUS" = "200" ] || [ "$MAIN_STATUS" = "301" ] || [ "$MAIN_STATUS" = "302" ]; then
    echo -e "${GREEN}✓ Main site responding (HTTP $MAIN_STATUS)${NC}"
else
    echo -e "${RED}✗ Main site FAILED (HTTP $MAIN_STATUS)${NC}"
    if [ "$MAIN_STATUS" = "502" ] || [ "$MAIN_STATUS" = "521" ]; then
        echo "  → Origin server not responding"
    elif [ "$MAIN_STATUS" = "000" ]; then
        echo "  → Timeout - Server not responding"
    fi
fi
echo ""

# Test 2: Check API
echo -e "${YELLOW}[2/6] Testing API (api.myva.click)...${NC}"
API_STATUS=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 https://$API_DOMAIN/health)
if [ "$API_STATUS" = "200" ]; then
    echo -e "${GREEN}✓ API responding (HTTP $API_STATUS)${NC}"
else
    echo -e "${RED}✗ API FAILED (HTTP $API_STATUS)${NC}"
fi
echo ""

# Test 3: DNS check
echo -e "${YELLOW}[3/6] Checking DNS records...${NC}"
MAIN_DNS=$(dig +short $MAIN_DOMAIN | head -1)
API_DNS=$(dig +short $API_DOMAIN | head -1)
echo "  Main DNS: $MAIN_DNS (Cloudflare proxied)"
echo "  API DNS:  $API_DNS"
echo ""

# Test 4: Check Cloudflare headers
echo -e "${YELLOW}[4/6] Checking Cloudflare configuration...${NC}"
CF_HEADERS=$(curl -sI https://$MAIN_DOMAIN)
if echo "$CF_HEADERS" | grep -q "cf-ray"; then
    CF_RAY=$(echo "$CF_HEADERS" | grep -i "cf-ray" | cut -d: -f2 | tr -d ' \r')
    echo -e "${GREEN}✓ Cloudflare is proxying${NC}"
    echo "  CF-RAY: $CF_RAY"
else
    echo -e "${YELLOW}⚠️  Not proxied through Cloudflare${NC}"
fi
echo ""

# Test 5: Tailscale SSH check
echo -e "${YELLOW}[5/6] Testing Tailscale SSH connectivity...${NC}"
if timeout 5 ssh -o ConnectTimeout=3 deploy@$SERVER_IP 'echo ok' 2>/dev/null; then
    echo -e "${GREEN}✓ Tailscale SSH is working${NC}"
else
    echo -e "${RED}✗ Cannot reach server via Tailscale${NC}"
    echo "  → Make sure Tailscale is connected: tailscale status"
fi
echo ""

# Test 6: Check deployment
echo -e "${YELLOW}[6/6] Checking deployment...${NC}"
LATEST_COMMIT=$(git -C . rev-parse --short HEAD 2>/dev/null || echo "unknown")
echo "  Local commit: $LATEST_COMMIT"
echo "  App path: $APP_PATH"
echo ""

# Summary
echo "=========================================="
echo -e "${BLUE}📋 Diagnosis Summary${NC}"
echo "=========================================="
echo ""

if [ "$MAIN_STATUS" = "502" ] || [ "$MAIN_STATUS" = "521" ]; then
    echo -e "${RED}🚨 Server down detected${NC}"
    echo ""
    echo "Quick fixes to try:"
    echo ""
    echo "1. ${BLUE}Check what's running:${NC}"
    echo "   ssh deploy@$SERVER_IP 'pm2 list && docker ps'"
    echo ""
    echo "2. ${BLUE}Check logs:${NC}"
    echo "   ssh deploy@$SERVER_IP 'pm2 logs --lines 50'"
    echo ""
    echo "3. ${BLUE}Restart everything:${NC}"
    echo "   ssh deploy@$SERVER_IP 'cd $APP_PATH && pm2 restart all'"
    echo ""
    echo "4. ${BLUE}Full rebuild:${NC}"
    echo "   ssh deploy@$SERVER_IP 'cd $APP_PATH && git pull && npm install && npm run build && pm2 restart all'"
    echo ""
elif [ "$MAIN_STATUS" = "200" ]; then
    echo -e "${GREEN}✅ Everything looks good!${NC}"
else
    echo -e "${YELLOW}⚠️  Unexpected status: $MAIN_STATUS${NC}"
fi
