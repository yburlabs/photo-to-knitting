#!/bin/sh
# Манекены для поправки длины по телу (web/body.js, onBody): свитеры разной длины и ширины на разных телах и в двух позах.
# sh calibrate.sh [список имён]. На выходе work/calib/имя.png и имя.blend; настоящая длина в work/calib/имя.txt (Top). Около 4 минут на манекен
cd "$(dirname "$0")/work"; S=..
mkdir -p calib
# имя:тело:высота шеи:длина:ширина:угол рук:тело SMPL
ALL="f100:f_smpl_average_A40:141:1:1:40:1 f80:f_smpl_average_A40:141:0.8:1:40:1 f125:f_smpl_average_A40:141:1.25:1:40:1 fw115:f_smpl_average_A40:141:1:1.15:40:1
m100:m_smpl_average_A40:153:1:1.1:40:1 m125:m_smpl_average_A40:153:1.25:1.1:40:1
fs100:f_slim_A40:141:1:1:40:1 fs125:f_slim_A40:141:1.25:1:40:1 fd100:f_wide_A40:141:1:1.15:40:1 fd125:f_wide_A40:141:1.25:1.15:40:1
md100:m_wide_A40:153:1:1.25:40:1 md80:m_wide_A40:153:0.8:1.25:40:1
t100:mean_all_tpose:147:1:1.05:0:0 t125:mean_all_tpose:147:1.25:1.05:0:0 mf100:mean_female:141:1:1.05:42:0"
[ -f GarmentCode/assets/bodies/f_slim_A40.obj ] || bl/bin/python $S/bodies.py
for c in $ALL; do
  IFS=: read n b k l w a smpl <<E
$c
E
  [ $# -gt 0 ] && ! echo " $* " | grep -q " $n " && continue
  export BODY=$b NECK=$k LEN=$l WID=$w ANG=$a SMPL=$smpl
  gc/bin/python $S/gcspec.py > calib/$n.txt
  PYOPENGL_PLATFORM=osmesa gc/bin/python $S/gcrun.py > calib/$n.log 2>&1
  bl/bin/python $S/gc_blend.py -- gcout/sweater >> calib/$n.log 2>&1
  cp gc_draped.blend calib/$n.blend; cp front_gc.npy calib/${n}_front.npy
  bl/bin/python $S/render.py -- calib/$n.png "$PWD/calib/$n.blend" calib/${n}_front.npy 32 >> calib/$n.log 2>&1
  echo "$n done $(date +%T)" >> calib/progress.txt
done
