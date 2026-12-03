#!/usr/bin/env bash
# Wipes and reloads all BackHaulBid demo data (Postgres x4 + MongoDB) with times relative to "now".
# Usage:
#   bash backhaulbid-demo-data/seed/seed.sh                 # local docker compose stack
#   bash backhaulbid-demo-data/seed/seed.sh --k3s           # K3s external DBs (Aiven Postgres + MongoDB Atlas)
#   bash backhaulbid-demo-data/seed/seed.sh --k3s --skip-gen # nạp thẳng thư mục out/ có sẵn, bỏ qua generate.mjs
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"

TARGET="${TARGET:-docker}"
SKIP_GEN=false
for arg in "$@"; do
  case "$arg" in
    --k3s|k3s) TARGET="k3s" ;;
    --skip-gen) SKIP_GEN=true ;;
  esac
done

PG=backhaulbid-postgres
MONGO=backhaulbid-mongodb
UPLOADER=backhaulbid-bidding-service
if [[ "$TARGET" == "k3s" ]]; then
  ENV_FILE="${ENV_FILE:-../../backhaulbid-infrastructure/k3s/.env.k3s}"
else
  ENV_FILE="${ENV_FILE:-../../backhaulbid-infrastructure/.env}"
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: Missing env file: $ENV_FILE" >&2
  exit 1
fi
env_val() {
  grep -E "^$1=" "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '\r' || true
}

if [[ "$SKIP_GEN" == "false" ]]; then
  # 1. Media: plan → render only local files or slots missing from media-manifest.json.
  ENV_FILE="$ENV_FILE" node generate.mjs plan
  if node -e "const r=require('./media-requests.json'),fs=require('fs'),m=fs.existsSync('media-manifest.json')?require('./media-manifest.json'):{};process.exit(r.some(x=>(x.local||!m[x.slot])&&!fs.existsSync('media/'+x.slot+'.'+x.ext))?0:1)"; then
    python render_media.py
  fi
  if node -e "const r=require('./media-requests.json'),fs=require('fs');const m=fs.existsSync('media-manifest.json')?require('./media-manifest.json'):{};process.exit(r.some(x=>!x.local&&!m[x.slot])?0:1)"; then
    if [[ "$TARGET" == "k3s" ]]; then
      echo "ERROR: media-manifest.json thieu anh chua upload len S3; chay tren local docker truoc hoac upload bo sung." >&2
      exit 1
    fi
    docker exec "$UPLOADER" sh -c 'rm -rf /tmp/seed-media && mkdir -p /tmp/seed-media'
    tar --exclude='media/_base' -cf - media media-requests.json upload_media.mjs $( [ -f media-manifest.json ] && echo media-manifest.json ) \
      | docker exec -i "$UPLOADER" tar -xf - -C /tmp/seed-media
    docker exec "$UPLOADER" node /tmp/seed-media/upload_media.mjs /tmp/seed-media
    docker cp "$UPLOADER:/tmp/seed-media/media-manifest.json" ./media-manifest.json
  fi

  # 2. Build SQL + Mongo script.
  ENV_FILE="$ENV_FILE" node generate.mjs
fi

# 3. Load. Each SQL file truncates every table of its database except flyway_schema_history.
if [[ "$TARGET" == "k3s" ]]; then
  PG_HOST=$(env_val POSTGRES_HOST)
  PG_PORT=$(env_val POSTGRES_PORT)
  PG_USER=$(env_val POSTGRES_USER)
  PG_PASS=$(env_val POSTGRES_PASSWORD)
  PG_SSL=$(env_val POSTGRES_SSLMODE); PG_SSL=${PG_SSL:-require}
  MONGO_URI=$(env_val MONGO_BIDDING_URI)
  K8S_NS="${K8S_NS:-backhaulbid}"

  has_docker() { command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; }

  for db in identity fleet wallet contract; do
    upper_db=$(printf '%s' "$db" | tr '[:lower:]' '[:upper:]')
    raw_url=$(env_val "POSTGRES_${upper_db}_URL")
    [[ -z "$raw_url" ]] && raw_url=$(env_val "POSTGRES_${upper_db}_URI")
    custom_user=$(env_val "POSTGRES_${upper_db}_USER")
    custom_pass=$(env_val "POSTGRES_${upper_db}_PASSWORD")

    if [[ -n "$raw_url" ]]; then
      if command -v node >/dev/null 2>&1; then
        mapfile -t pg_conn < <(node -e '
          const raw = process.argv[1].replace(/^jdbc:/, "");
          const u = new URL(raw);
          const defSsl = process.argv[2] || "require";
          const host = u.hostname || "";
          const port = u.port || "5432";
          const db = (u.pathname || "/defaultdb").replace(/^\//, "") || "defaultdb";
          const user = decodeURIComponent(u.username || "") || process.argv[3] || "avnadmin";
          const pass = decodeURIComponent(u.password || "") || process.argv[4] || "";
          const ssl = u.searchParams.get("sslmode") || defSsl;
          console.log([host, port, user, pass, db, ssl].join("\n"));
        ' "$raw_url" "$PG_SSL" "${custom_user:-$PG_USER}" "${custom_pass:-$PG_PASS}")
      else
        mapfile -t pg_conn < <(python3 - "$raw_url" "$PG_SSL" "${custom_user:-$PG_USER}" "${custom_pass:-$PG_PASS}" <<'PY'
import sys
from urllib.parse import urlparse, unquote, parse_qs
raw = sys.argv[1].removeprefix("jdbc:")
u = urlparse(raw)
host = u.hostname or ""
port = str(u.port or 5432)
db = (u.path or "/defaultdb").lstrip("/") or "defaultdb"
user = unquote(u.username) if u.username is not None else (sys.argv[3] or "avnadmin")
pw = unquote(u.password) if u.password is not None else (sys.argv[4] or "")
ssl = (parse_qs(u.query).get("sslmode") or [sys.argv[2] or "require"])[0]
for x in (host, port, user, pw, db, ssl):
    print(x)
PY
)
      fi
      cur_host="${pg_conn[0]}"
      cur_port="${pg_conn[1]}"
      cur_user="${pg_conn[2]}"
      cur_pass="${pg_conn[3]}"
      cur_db="${pg_conn[4]}"
      cur_ssl="${pg_conn[5]}"
    else
      cur_host="$PG_HOST"
      cur_port="$PG_PORT"
      cur_user="${custom_user:-$PG_USER}"
      cur_pass="${custom_pass:-$PG_PASS}"
      cur_db="backhaulbid_$db"
      cur_ssl="$PG_SSL"
    fi

    echo "→ [k3s/Aiven] $db (${cur_host}:${cur_port}/${cur_db})"
    if command -v psql >/dev/null 2>&1; then
      PGSSLMODE="$cur_ssl" PGPASSWORD="$cur_pass" psql -q -v ON_ERROR_STOP=1 \
        -h "$cur_host" -p "$cur_port" -U "$cur_user" -d "$cur_db" < "out/$db.sql"
    elif has_docker; then
      docker run --rm -i -e PGSSLMODE="$cur_ssl" -e PGPASSWORD="$cur_pass" postgres:16-alpine \
        psql -q -v ON_ERROR_STOP=1 -h "$cur_host" -p "$cur_port" -U "$cur_user" -d "$cur_db" < "out/$db.sql"
    elif command -v kubectl >/dev/null 2>&1; then
      kubectl -n "$K8S_NS" run "seed-pg-$$-$db" --rm -i --restart=Never --quiet \
        --image=postgres:16-alpine --env="PGSSLMODE=$cur_ssl" --env="PGPASSWORD=$cur_pass" \
        -- psql -q -v ON_ERROR_STOP=1 -h "$cur_host" -p "$cur_port" -U "$cur_user" -d "$cur_db" < "out/$db.sql"
    else
      echo "ERROR: Can psql, docker, hoac kubectl de nap PostgreSQL." >&2
      exit 1
    fi
  done

  echo "→ [k3s/Atlas] mongodb"
  if command -v mongosh >/dev/null 2>&1; then
    mongosh --quiet "$MONGO_URI" out/mongo.js
  elif has_docker; then
    docker run --rm -i -e MONGO_URI="$MONGO_URI" mongo:7 sh -c 'cat >/tmp/m.js && mongosh --quiet "$MONGO_URI" /tmp/m.js' < out/mongo.js
  elif command -v kubectl >/dev/null 2>&1; then
    kubectl -n "$K8S_NS" run "seed-mongo-$$" --rm -i --restart=Never --quiet \
      --image=mongo:7 --env="MONGO_URI=$MONGO_URI" \
      -- sh -c 'cat >/tmp/m.js && mongosh --quiet "$MONGO_URI" /tmp/m.js' < out/mongo.js
  else
    echo "ERROR: Can mongosh, docker, hoac kubectl de nap MongoDB." >&2
    exit 1
  fi
  echo "Done (k3s). Neu can xoa cache Redis/Valkey cu, hay restart hoac FLUSHDB Redis va chay verify.mjs."
else
  PG_USER=$(env_val POSTGRES_USER); PG_USER=${PG_USER:-backhaulbid}
  MONGO_USER=$(env_val MONGO_USER); MONGO_USER=${MONGO_USER:-backhaulbid}
  MONGO_PASSWORD=$(env_val MONGO_PASSWORD)

  for db in identity fleet wallet contract; do
    echo "→ backhaulbid_$db"
    docker exec -i "$PG" psql -q -v ON_ERROR_STOP=1 -U "$PG_USER" -d "backhaulbid_$db" < "out/$db.sql"
  done
  echo "→ mongodb"
  docker cp out/mongo.js "$MONGO:/tmp/seed-mongo.js"
  docker exec "$MONGO" mongosh --quiet -u "$MONGO_USER" -p "$MONGO_PASSWORD" --authenticationDatabase admin /tmp/seed-mongo.js
  echo "Done. Accounts: see README.md (password in master.mjs)."
fi
