#!/bin/sh
# Манекены для поправки длины по телу (web/body.js, onBody): 6 свитеров разной длины и ширины на женском и мужском теле.
# На выходе work/calib/*.png; настоящая длина в work/calib/*.txt (Top). Около 25 минут
cd "$(dirname "$0")/work"; S=..
mkdir -p calib
for c in f100:f_smpl_average_A40:141:1:1 f80:f_smpl_average_A40:141:0.8:1 f125:f_smpl_average_A40:141:1.25:1 fw115:f_smpl_average_A40:141:1:1.15 m100:m_smpl_average_A40:153:1:1.1 m125:m_smpl_average_A40:153:1.25:1.1; do
  IFS=: read n b k l w <<E
$c
E
  export BODY=$b NECK=$k LEN=$l WID=$w
  gc/bin/python $S/gcspec.py > calib/$n.txt
  PYOPENGL_PLATFORM=osmesa gc/bin/python $S/gcrun.py > calib/$n.log 2>&1
  bl/bin/python $S/gc_blend.py -- gcout/sweater >> calib/$n.log 2>&1
  bl/bin/python $S/render.py -- calib/$n.png "$PWD/gc_draped.blend" front_gc.npy 32 >> calib/$n.log 2>&1
  echo "$n done $(date +%T)" >> calib/progress.txt
done
