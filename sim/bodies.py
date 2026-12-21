# Худее и полнее манекены GarmentCode: обхваты в 0,92 и 1,12 раза при том же росте
import shutil

D = "GarmentCode/assets/bodies/"
for src, dst, k in (("f_smpl_average_A40", "f_slim_A40", 0.92), ("f_smpl_average_A40", "f_wide_A40", 1.12), ("m_smpl_average_A40", "m_wide_A40", 1.12)):
    out = []
    for line in open(D + src + ".obj"):
        if line.startswith("v "):
            x, y, z = map(float, line.split()[1:4])
            line = f"v {x * k:.6f} {y:.6f} {z * k:.6f}\n"
        out.append(line)
    open(D + dst + ".obj", "w").writelines(out)
    shutil.copy(D + src + ".yaml", D + dst + ".yaml")
