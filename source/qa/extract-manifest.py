import pefile, os, re
base = r'C:\Users\Administrator\RaccoonWork\jingpan-guardian'
pe = pefile.PE(os.path.join(base, 'app', 'node_modules', 'electron', 'dist', 'electron.exe'), fast_load=True)
pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_RESOURCE']])
mani = None
def walk(n, t):
    global mani
    if hasattr(n, 'directory'):
        for c in n.directory.entries: walk(c, t)
    elif hasattr(n, 'data') and t == 24:
        mani = pe.get_data(n.data.struct.OffsetToData, n.data.struct.Size)
for e in pe.DIRECTORY_ENTRY_RESOURCE.entries: walk(e, e.id)
pe.close()
print('original manifest bytes:', len(mani))
print(mani.decode('utf-8', errors='replace'))
open(os.path.join(base, 'app', 'build', 'original.manifest'), 'wb').write(mani)