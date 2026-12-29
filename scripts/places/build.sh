# From the table of confirmed places to every data file the pages read.
#
#   PY=python bash build.sh DATA ROADS [nofetch]
#
# DATA holds verified_ok.parquet (gather/finish.py), outlines.parquet, terminals.json (gather/outline_pull.py, term_pull.py)
# and osm_stations.json (fetch-stations.py). ROADS is the folder gather/roads_index.py filled, or several joined with ";".
# "nofetch" starts from the timing step. About 12 minutes and 6 GB of memory with PROCS=8; run it with nothing else heavy
# beside it, and check that it ends in "BUILT": a step that ran out of memory once looked finished.
set -o pipefail
DATA=$1; ROADS=$2; PY=${PY:-python}; export PYTHONUTF8=1 OPENBLAS_NUM_THREADS=1; cd "$(dirname "$0")/.."; RAW="$DATA/around_raw.pkl"
if [ "$3" != "nofetch" ]; then
  PLACES_TABLE="$DATA/verified_ok.parquet" AROUND_RAW="$RAW" $PY -u fetch-nearby-places.py > "$DATA/fetch.log" 2>&1 || { echo "FETCH FAILED"; tail -5 "$DATA/fetch.log"; exit 1; }
  tail -4 "$DATA/fetch.log"
fi
PROCS=${PROCS:-8} $PY -u places/travel-times.py "$RAW" "$ROADS" "$DATA/outlines.parquet" "$DATA/terminals.json" data > "$DATA/travel.log" 2>&1 || { echo "TIMING FAILED"; tail -5 "$DATA/travel.log"; exit 1; }
tail -3 "$DATA/travel.log"
$PY places/city-stats.py "$RAW" data "$DATA/osm_stations.json" | tail -5 || exit 1
$PY places/dish-stats.py "$RAW" data | tail -3 || exit 1
$PY places/block-maps.py "$RAW" "$ROADS" data | cut -c1-900 || exit 1
node places/gate.js | tail -12 || exit 1
rm -rf __pycache__ places/__pycache__
echo "BUILT $(date +%H:%M:%S)"
