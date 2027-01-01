#!/bin/bash
# install.sh <commit> : the page "Install it for your company" of that commit, step by step, on this machine. Differences: PostgreSQL and Node 24 are here already, the source is the commit and not a tag, and systemd does not run here, so step 4 starts the same command as the same user
set -e; C=$1; pg_lsclusters | grep -q '16 *main *5432 *online' || pg_ctlcluster 16 main start; export PATH=/opt/node24/bin:$PATH
id hoterp >/dev/null 2>&1 || useradd --create-home --home-dir /opt/hoterp --shell /bin/bash hoterp
cd /tmp; pkill -u hoterp || true; sleep 2; su postgres -c "dropdb -p 5432 --if-exists --force hoterp"; su postgres -c "createuser -p 5432 hoterp" || true; su postgres -c "createdb -p 5432 --owner=hoterp --encoding=UTF8 --locale=en_US.UTF-8 --template=template0 hoterp"
rm -rf /opt/hoterp/app; git clone -q /home/claude/hoterp /tmp/inst-src; git -C /tmp/inst-src checkout -q $C; git -C /tmp/inst-src rev-parse HEAD; mv /tmp/inst-src /opt/hoterp/app; chown -R hoterp: /opt/hoterp
cat > /tmp/inst-user.sh <<'U'
set -e; cd ~/app; export PATH=/opt/node24/bin:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0
(umask 077; cat > .env <<END
NODE_ENV=production
OS_DATABASE_URL=postgres://hoterp@localhost/hoterp?host=/var/run/postgresql
OS_AUTH_SECRET=$(openssl rand -hex 32)
OS_SECRET_KEY=$(openssl rand -hex 32)
OS_BASE_URL=http://localhost:4002
OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true
OS_LOCALIZATION_CURRENCY=USD
END
)
ls -l .env | cut -c1-10; npx -y pnpm@10 install --frozen-lockfile 2>&1 | tail -2; npx -y pnpm@10 build 2>&1 | grep -E "Build complete|rror|Artifact"
U
E2="env HTTPS_PROXY=$HTTPS_PROXY HTTP_PROXY=$HTTP_PROXY NODE_EXTRA_CA_CERTS=$NODE_EXTRA_CA_CERTS"; su hoterp -s /bin/bash -c "$E2 HOME=/opt/hoterp bash /tmp/inst-user.sh"
su hoterp -s /bin/bash -c "cd /opt/hoterp/app && env -i HOME=/opt/hoterp PATH=/opt/node24/bin:/usr/bin:/bin setsid /opt/hoterp/app/node_modules/.bin/objectstack start -p 4002 > /opt/hoterp/log 2>&1 & echo \$! > /opt/hoterp/pid"
for i in $(seq 90); do curl -sf localhost:4002/api/v1/ready >/dev/null && break; sleep 1; done; echo "ready after $i s: $(curl -s localhost:4002/api/v1/ready | cut -c1-200)"
curl -s -o /dev/null -w 'console %{http_code}\n' localhost:4002/_console/
