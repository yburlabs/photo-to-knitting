# Checking the program on a sweater with known sizes

A photo of a garment worn by a person has no known sizes, so the laid-flat step cannot be checked on it.
Here the sweater is sewn from the program's own pattern pieces and put on a mannequin by cloth physics.
Its sizes are then known to the millimetre, and the photo of the mannequin can be fed back to the program.

Two simulators dress the same body (the female SMPL body in A-pose from GarmentCode):

- **Blender** (`bpy`, no screen): `gen.py` builds the pieces as a mesh around the body, `sim.py` sews and drapes them.
  The start shape is inflated so it does not cut into the body; the springs then shrink it to the true lengths.
- **GarmentCode** with its Warp simulator, built without a graphics card: `gcspec.py` writes the same pieces as a sewing pattern, `gcrun.py` simulates it.

`render.py` gives both the same knitted texture, made stitch by stitch from the chart (`texture.py`), and the same light.

```
sh sim/setup.sh                                          # once, Linux: about a minute plus downloads
uv run server.py &                                       # the program itself
python sim/export.py photo.jpg > sim/work/parts.json     # pieces and chart from the program (needs playwright)
sh sim/run.sh                                            # about 6 minutes on two CPU cores
```

Results: `sim/work/worn_blender.png`, `sim/work/worn_garmentcode.png`. After draping, the Blender pieces keep their lengths within 1% (median).

First run on the pink sweater (length / width 1.09): laid flat by Nano Banana from the Blender photo 1.02-1.10,
from the GarmentCode photo 1.19-1.42, and the three variants differed by more than 12%, so the program refuses it.

## Length from the body

`calibrate.sh` dresses mannequins in sweaters from 46 to 72 cm long: the female and male GarmentCode bodies, both made 0.92 and 1.12 times as wide,
a mean female body and a T-pose body (`bodies.py` makes the wide and slim ones). `render.py` also takes `YAW`, `CAM_Z` and `LENS` to turn the camera,
raise it or change the lens. On each photo the program cuts the garment and `person.py` measures the visible front length in arm lengths.
About 0.3 arm goes over the shoulder, raised arms lift the hem, and the arm between joints is 0.83 (women) or 0.72 (men) of the table's
neck-to-wrist minus half the back. On 27 photos: median error 1.7%, worst 7.4%; left out of the fit, median 2.1%, worst 8.8%.
