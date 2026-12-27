import os
base = r'C:\Users\Administrator\RaccoonWork\jingpan-guardian\app\build'
m = open(os.path.join(base, 'original.manifest'), encoding='utf-8').read()
assert 'level="asInvoker"' in m
m = m.replace('level="asInvoker"', 'level="requireAdministrator"')
open(os.path.join(base, 'app.manifest'), 'w', encoding='utf-8', newline='').write(m)
print('app.manifest regenerated from original, admin level set, bytes:', len(m.encode('utf-8')))