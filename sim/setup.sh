#!/bin/sh
# Одноразовая установка в sim/work (Linux): Blender как пакет Python, GarmentCode и его симулятор Warp без видеокарты
set -e
cd "$(dirname "$0")"; mkdir -p work; cd work
uv venv -q -p 3.13 bl && VIRTUAL_ENV=bl uv pip install -q bpy numpy opencv-python-headless
[ -d GarmentCode ] || git clone -q --depth 1 https://github.com/maria-korosteleva/GarmentCode.git
[ -d warp ] || git clone -q --depth 1 https://github.com/maria-korosteleva/NvidiaWarp-GarmentCode.git warp
(cd warp && python3 build_lib.py --no_standalone --no_verbose)
# без CUDA ядрам нужен компилятор warp-clang: берём его из официального warp-lang той же версии
pip download -q --no-deps warp-lang==1.0.0 --platform manylinux2014_x86_64 --only-binary=:all: -d wl
python3 -c "import zipfile, glob; zipfile.ZipFile(glob.glob('wl/*.whl')[0]).extract('warp/bin/warp-clang.so', 'wl')"
cp wl/warp/bin/warp-clang.so warp/warp/bin/
# у этого компилятора на один аргумент больше
sed -i 's/compile_cpp(src, cpp_path, inc_path, obj_path, mode == "debug")$/compile_cpp(src, cpp_path, inc_path, obj_path, mode == "debug", verify_fp)/' warp/warp/build.py
# на процессоре кадр короче, и GarmentCode считал свитер неподвижным уже после 11 кадров
sed -i 's/frame >= config.min_sim_steps:/frame >= max(config.min_sim_steps, 150):/' GarmentCode/pygarment/meshgen/simulation.py
cp GarmentCode/system.template.json GarmentCode/system.json
uv venv -q -p 3.11 gc
VIRTUAL_ENV=gc uv pip install -q "numpy<2" scipy pyyaml svgwrite psutil matplotlib svgpathtools cairosvg trimesh libigl cgal pyrender PyOpenGL==3.1.0
VIRTUAL_ENV=gc uv pip install -q -e warp
VIRTUAL_ENV=gc uv pip install -q -e GarmentCode --no-deps
