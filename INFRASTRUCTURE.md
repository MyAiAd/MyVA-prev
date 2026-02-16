# MyVA Infrastructure Deployment Guide

## Overview

This guide covers deploying the complete MyVA platform stack on a Hetzner VPS.

**Services:**
- Next.js App (main web application)
- Redis (caching and job queue)
- Whisper STT (speech-to-text)
- PicoClaw Gateway (AI agent)
- Ralphy Worker (build queue processor)
- Nginx (reverse proxy with SSL)

**Resources Required:**
- CPU: 4-6 cores
- RAM: 8-16 GB
- Disk: 50 GB SSD
- OS: Ubuntu 22.04 LTS

---

## Pre-requisites

### 1. Server Setup

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Install Docker and Docker Compose
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER

# Install Nginx
sudo apt install -y nginx

# Install PM2 (for Next.js)
sudo npm install -g pm2

# Install Supabase CLI (for migrations)
npm install -g supabase
```

### 2. Create Deployment User

```bash
sudo useradd -m -s /bin/bash myva
sudo usermod -aG docker myva
sudo mkdir -p /opt/myva
sudo chown myva:myva /opt/myva
```

### 3. Clone Repository

```bash
sudo su - myva
cd /opt/myva
git clone https://github.com/MyAiAd/MyVA.git .
```

---

## Configuration

### 1. Environment Variables

Create `/opt/myva/.env.local`:

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_KEY=your-service-key
DATABASE_URL=postgresql://postgres:password@db.supabase.co:5432/postgres

# Redis
REDIS_URL=redis://localhost:6379

# VAPID (for push notifications)
VAPID_PUBLIC_KEY=your-public-key
VAPID_PRIVATE_KEY=your-private-key

# Optional: Analytics
NEXT_PUBLIC_ANALYTICS_URL=https://analytics.yourdomain.com
```

### 2. Nginx Configuration

```bash
# Copy nginx config
sudo cp nginx/myva.conf /etc/nginx/sites-available/myva.conf
sudo ln -s /etc/nginx/sites-available/myva.conf /etc/nginx/sites-enabled/

# Add Cloudflare origin certificate
sudo mkdir -p /etc/nginx/ssl
sudo nano /etc/nginx/ssl/cloudflare-origin.pem
sudo nano /etc/nginx/ssl/cloudflare-origin-key.pem
sudo chmod 600 /etc/nginx/ssl/*

# Test and reload
sudo nginx -t
sudo systemctl reload nginx
```

### 3. Fail2ban Configuration

```bash
# Install fail2ban
sudo apt install -y fail2ban

# Copy filters
sudo cp nginx/fail2ban-filter-api-abuse.conf /etc/fail2ban/filter.d/myva-api-abuse.conf
sudo cp nginx/fail2ban-filter-auth-brute.conf /etc/fail2ban/filter.d/myva-auth-brute.conf
sudo cp nginx/fail2ban-filter-404-spam.conf /etc/fail2ban/filter.d/myva-404-spam.conf

# Copy jail config
sudo cp nginx/fail2ban-jail.conf /etc/fail2ban/jail.d/myva.conf

# Restart fail2ban
sudo systemctl restart fail2ban
```

---

## Initial Deployment

### 1. Build Next.js App

```bash
cd /opt/myva
npm install
npm run build
```

### 2. Run Database Migrations

```bash
supabase db push --db-url "$DATABASE_URL"
```

### 3. Seed System Templates (optional)

```bash
psql $DATABASE_URL < supabase/seed.sql
```

### 4. Start Docker Services

```bash
# Start all services
docker-compose up -d

# Verify services
docker-compose ps
docker-compose logs -f
```

### 5. Start Next.js App with PM2

```bash
pm2 start npm --name myva -- start
pm2 save
pm2 startup
```

### 6. Verify Deployment

```bash
# Check Next.js
curl http://localhost:3000

# Check Whisper
curl http://localhost:8000/health

# Check Redis
docker exec myva-redis redis-cli ping

# Check Nginx
curl https://your-domain.com
```

---

## Ongoing Deployments

Use the automated deployment script:

```bash
sudo su - myva
cd /opt/myva
./scripts/deploy.sh
```

The script will:
1. Pull latest code
2. Install dependencies
3. Run migrations
4. Build Next.js app
5. Rebuild Docker images
6. Restart services
7. Run health checks
8. Reload Nginx

---

## Service Management

### Docker Services

```bash
# View status
docker-compose ps

# View logs
docker-compose logs -f [service]

# Restart service
docker-compose restart [service]

# Stop all services
docker-compose down

# Start all services
docker-compose up -d
```

### Next.js App (PM2)

```bash
# View status
pm2 status

# View logs
pm2 logs myva

# Restart app
pm2 restart myva

# Stop app
pm2 stop myva
```

### Nginx

```bash
# Test config
sudo nginx -t

# Reload
sudo systemctl reload nginx

# Restart
sudo systemctl restart nginx

# View logs
sudo tail -f /var/log/nginx/myva-access.log
sudo tail -f /var/log/nginx/myva-error.log
```

---

## Monitoring

### Log Files

```bash
# Deployment logs
tail -f /var/log/myva/deploy.log

# Nginx logs
tail -f /var/log/nginx/myva-access.log
tail -f /var/log/nginx/myva-error.log

# Docker logs
docker-compose logs -f

# PM2 logs
pm2 logs myva

# Ralphy worker logs
docker logs -f myva-ralphy-worker

# Fail2ban logs
sudo tail -f /var/log/fail2ban.log
```

### Health Checks

```bash
# Next.js
curl http://localhost:3000/api/health

# Whisper
curl http://localhost:8000/health

# Redis
docker exec myva-redis redis-cli ping

# PicoClaw
curl http://localhost:8080/health

# Full system check
./scripts/health-check.sh
```

---

## Backups

### Database Backup

```bash
# Supabase automatic backups (daily)
# Download from Supabase dashboard

# Manual backup
pg_dump $DATABASE_URL > backup-$(date +%Y%m%d).sql
```

### Docker Volumes

```bash
# Backup Redis data
docker run --rm -v myva_redis-data:/data -v $(pwd):/backup ubuntu tar czf /backup/redis-backup.tar.gz /data

# Backup Whisper models
docker run --rm -v myva_whisper-models:/data -v $(pwd):/backup ubuntu tar czf /backup/whisper-models.tar.gz /data
```

---

## Troubleshooting

### Service Won't Start

```bash
# Check Docker logs
docker-compose logs [service]

# Check disk space
df -h

# Check memory
free -h

# Check Docker
docker info
```

### High CPU/Memory Usage

```bash
# Check resource usage
docker stats

# Check processes
top

# Restart services
docker-compose restart
```

### Connection Errors

```bash
# Check ports
sudo netstat -tulpn | grep LISTEN

# Check firewall
sudo ufw status

# Check Nginx config
sudo nginx -t
```

---

## Security

### Firewall Rules

```bash
# Allow SSH, HTTP, HTTPS only
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow ssh
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

### SSL Certificate Renewal

```bash
# Cloudflare origin certificate (15-year validity)
# Manual renewal only when certificate expires
```

### Update Dependencies

```bash
# Update Docker images
docker-compose pull
docker-compose up -d

# Update Node packages
npm update
npm audit fix
```

---

## Performance Tuning

### Docker Resource Limits

Edit `docker-compose.yml` to adjust CPU/memory limits based on server capacity.

### Redis Configuration

```bash
# Adjust maxmemory in docker-compose.yml
# Default: 512MB
# Recommended: 1GB for production
```

### Nginx Caching

Already configured for static assets (7-day cache).

### PM2 Cluster Mode

```bash
# Run multiple Next.js instances
pm2 start npm --name myva -i max -- start
```

---

## Contacts and Support

- GitHub: https://github.com/MyAiAd/MyVA
- Issues: https://github.com/MyAiAd/MyVA/issues

---

## License

MIT License - See LICENSE file for details
