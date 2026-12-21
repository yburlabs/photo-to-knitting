# Симуляция GarmentCode на процессоре: тот же свитер на том же манекене. Результат в gcout/sweater_*
import os
import sys

sys.path.insert(0, os.path.abspath("GarmentCode"))
import pygarment.data_config as data_config  # noqa: E402
from pygarment.meshgen.boxmeshgen import BoxMesh  # noqa: E402
from pygarment.meshgen.sim_config import PathCofig  # noqa: E402
from pygarment.meshgen.simulation import run_sim  # noqa: E402

props = data_config.Properties("GarmentCode/assets/Sim_props/default_sim_props.yaml")
props.set_section_stats("sim", fails={}, sim_time={}, spf={}, fin_frame={}, body_collisions={}, self_collisions={})
props.set_section_stats("render", render_time={})
os.chdir("GarmentCode")
body, smpl = os.environ.get("BODY", "f_smpl_average_A40"), os.environ.get("SMPL", "1") == "1"
paths = PathCofig(in_element_path="../gcin", out_path="../gcout", in_name="sweater", body_name=body, smpl_body=smpl, add_timestamp=False)
box = BoxMesh(paths.in_g_spec, props["sim"]["config"]["resolution_scale"])
box.load()
box.serialize(paths, store_panels=False, uv_config=props["render"]["config"]["uv_texture"])
props.serialize(paths.element_sim_props)
run_sim(box.name, props, paths, save_v_norms=False, store_usd=False, optimize_storage=False, verbose=False)
