# Check a set of listings: chain store lists, inspection files, then each restaurant's own website (one polite visit each).
#
#   PY=python bash check.sh DATA CHECK WEB [shards] [sites at once in each] [minutes]
#
# DATA holds the downloads (extract_*.py, atp_*.py, gov_fetch.py); CHECK is what select_listings.py wrote; WEB is a new
# folder for the pages read. 150,000 sites take about 20 minutes with 8 shards of 60. Ends by adding the confirmed places
# to DATA/verified_ok.parquet.
set -e
DATA=$1; CHECK=$2; WEB=$3; N=${4:-8}; ATONCE=${5:-60}; MINUTES=${6:-25}; PY=${PY:-python}; cd "$(dirname "$0")"; export PYTHONUTF8=1 OPENBLAS_NUM_THREADS=1; mkdir -p "$WEB"
for f in atp_food atp_food2 gov; do [ -e "$CHECK/$f.parquet" ] || cp "$DATA/$f.parquet" "$CHECK/"; done
$PY match.py "$CHECK"; $PY match2.py "$CHECK"
$PY web_targets.py "$CHECK" "$WEB" $N
for k in $(seq 0 $((N - 1))); do $PY web_check.py "$WEB" $k $ATONCE $MINUTES > "$WEB/log$k.txt" 2>&1 & done; wait
$PY web_read.py "$CHECK" "$WEB"; $PY verify.py "$CHECK"; $PY finish.py "$DATA" "$CHECK"
echo CHECKED
