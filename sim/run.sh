#!/bin/sh
# Свитер из parts.json (python ../export.py фото.jpg > work/parts.json) на манекене: Blender и GarmentCode.
# На выходе work/worn_blender.png и work/worn_garmentcode.png с известными мерками свитера
set -e
cd "$(dirname "$0")/work"; S=..
bl/bin/python $S/body.py
bl/bin/python $S/gen.py
bl/bin/python $S/texture.py
bl/bin/python $S/sim.py 100
bl/bin/python $S/render.py -- worn_blender.png "$PWD/draped.blend" front_blender.npy 48
gc/bin/python $S/gcspec.py
PYOPENGL_PLATFORM=osmesa gc/bin/python $S/gcrun.py
bl/bin/python $S/gc_blend.py -- gcout/sweater
bl/bin/python $S/render.py -- worn_garmentcode.png "$PWD/gc_draped.blend" front_gc.npy 48
