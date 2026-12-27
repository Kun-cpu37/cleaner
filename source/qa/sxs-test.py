import subprocess, os
base = r'C:\Users\Administrator\RaccoonWork\jingpan-guardian'
for exe in [os.path.join(base, 'dist', 'builder', 'win-unpacked', 'JingPanGuardian.exe'),
            os.path.join(base, 'app', 'node_modules', 'electron', 'dist', 'electron.exe')]:
    try:
        p = subprocess.Popen([exe, '--version'], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        out, err = p.communicate(timeout=20)
        print(os.path.basename(exe), 'rc', p.returncode, out[:60], err[:150])
    except Exception as e:
        print(os.path.basename(exe), 'ERR', e)