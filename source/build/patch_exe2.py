# -*- coding: utf-8 -*-
"""净盘卫士 · 保守 PE 资源补丁（v3，最小改动）
 - RT_VERSION / RT_MANIFEST / RT_GROUP_ICON：仅重定向叶子 data entry 的 RVA/Size 到新节（目录树零改动）
 - RT_ICON：前 4 个图标叶子重定向；目录头+条目表整体搬迁到新节（追加 5..7 号图标），root 条目指向新目录头
 - 子目录偏移一律相对资源目录基址（DATA_DIRECTORY[2].VirtualAddress）
用法: python patch_exe2.py <target.exe> <icon.ico> <manifest.xml>
"""
import sys, struct, os
import pefile

def align(n, a=4): return (n + a - 1) // a * a

def parse_ico(path):
    data = open(path, 'rb').read()
    _, typ, cnt = struct.unpack_from('<HHH', data, 0)
    assert typ == 1
    entries = []
    for i in range(cnt):
        w, h, cc, rsv, planes, bc, size, off = struct.unpack_from('<BBBBHHII', data, 6 + i * 16)
        entries.append({'w': w or 256, 'h': h or 256, 'planes': planes or 1, 'bc': bc or 32,
                        'data': data[off:off + size]})
    entries.sort(key=lambda e: e['w'])
    return entries

def build_version_string(key, value):
    v = (value + '\0').encode('utf-16-le'); k = (key + '\0').encode('utf-16-le')
    total = 6 + align(len(k)) + align(len(v))
    return struct.pack('<HHH', total, len(v) // 2, 1) + k + b'\0' * (align(len(k)) - len(k)) + v + b'\0' * (align(len(v)) - len(v))

def build_string_table(lang, strings):
    children = b''.join(build_version_string(k, v) for k, v in strings)
    k = ('%08x' % lang).encode('utf-16-le')
    total = 6 + align(len(k)) + len(children)
    return struct.pack('<HHH', total, 0, 1) + k + b'\0' * (align(len(k)) - len(k)) + children

def build_vs_versioninfo(strings, lang=0x0804, cp=1200):
    fixed = struct.pack('<IIIIIIIIIIIII', 0xFEEF04BD, 0x00010000,
                        (1 << 16), 0, (1 << 16), 0, 0, 0, 0x00040004, 1, 0, 0, 0)
    st = build_string_table(lang, strings)
    k = 'StringFileInfo\0'.encode('utf-16-le')
    sfi = struct.pack('<HHH', 6 + align(len(k)) + len(st), 0, 1) + k + b'\0' * (align(len(k)) - len(k)) + st
    var = struct.pack('<II', lang, cp)
    kv = 'Translation\0'.encode('utf-16-le')
    varleaf = struct.pack('<HHH', 6 + align(len(kv)) + len(var), len(var), 1) + kv + b'\0' * (align(len(kv)) - len(kv)) + var
    kvw = 'VarFileInfo\0'.encode('utf-16-le')
    vfi = struct.pack('<HHH', 6 + align(len(kvw)) + len(varleaf), 0, 1) + kvw + b'\0' * (align(len(kvw)) - len(kvw)) + varleaf
    k2 = 'VS_VERSION_INFO\0'.encode('utf-16-le')
    total = 6 + align(len(k2)) + len(fixed) + len(sfi) + len(vfi)
    return struct.pack('<HHH', total, len(fixed), 0) + k2 + b'\0' * (align(len(k2)) - len(k2)) + fixed + sfi + vfi

def build_group_icon(entries):
    hdr = struct.pack('<HHH', 0, 1, len(entries))
    body = b''
    for i, e in enumerate(entries):
        body += struct.pack('<BBBBHHIH', e['w'] % 256, e['h'] % 256, 0, 0, e['planes'], e['bc'], len(e['data']), i + 1)
    return hdr + body

class LitePE(pefile.PE):
    def _calculate_entropy(self): self.entropy = 0.0

def main():
    target, ico, manifest = sys.argv[1], sys.argv[2], sys.argv[3]
    entries = parse_ico(ico)
    mani = open(manifest, 'rb').read()
    strings = [
        ('CompanyName', 'JingPan Tools'),
        ('FileDescription', '净盘卫士 · 强力清理版 —— C 盘强力清理与内存加速'),
        ('FileVersion', '4.0.0.0'),
        ('InternalName', 'JingPanGuardian'),
        ('LegalCopyright', 'Copyright © 2026 JingPan Tools'),
        ('LegalTrademarks', '净盘卫士'),
        ('OriginalFilename', 'JingPanGuardian.exe'),
        ('ProductName', '净盘卫士 · 强力清理版'),
        ('ProductVersion', '4.0.0.0'),
    ]
    version_data = build_vs_versioninfo(strings)
    group_data = build_group_icon(entries[:4])

    with open(target, 'ab') as f: f.write(b'\0' * (2 * 1024 * 1024))
    pe = LitePE(target, fast_load=True)
    pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_RESOURCE']])
    data = bytearray(pe.__data__)
    res_base = pe.OPTIONAL_HEADER.DATA_DIRECTORY[2].VirtualAddress
    root_off = pe.get_offset_from_rva(res_base)

    leaves = {}
    icon_dir_info = None
    def walk(n, tid, path=()):
        nonlocal icon_dir_info
        if hasattr(n, 'directory'):
            if tid == 3 and len(path) == 0:
                st = n.directory.struct
                icon_dir_info = (st.get_file_offset(), st.NumberOfIdEntries)
            for c in n.directory.entries: walk(c, tid, path + (getattr(c, 'id', None),))
        elif hasattr(n, 'data'):
            leaves[(tid,) + path] = n.data.struct.get_file_offset()
    for e in pe.DIRECTORY_ENTRY_RESOURCE.entries: walk(e, e.id)

    fa = pe.OPTIONAL_HEADER.FileAlignment
    sa = pe.OPTIONAL_HEADER.SectionAlignment
    sec = max(pe.sections, key=lambda s: s.VirtualAddress + max(s.Misc_VirtualSize, s.SizeOfRawData))
    sec_va = align(sec.VirtualAddress + max(sec.Misc_VirtualSize, sec.SizeOfRawData), sa)
    raw_off = align(max(s.PointerToRawData + s.SizeOfRawData for s in pe.sections), fa)

    content = bytearray()
    def add(b):
        nonlocal content
        rva = sec_va + len(content)
        content += b + b'\0' * (align(len(b)) - len(b))
        return rva

    icon_rvas = [add(e['data']) for e in entries]
    group_rva = add(group_data)
    ver_rva = add(version_data)
    man_rva = add(mani)

    # 1) 原地重定向叶子 data entry（目录树不动）
    def redirect(tid, name, rva, size):
        off = leaves[(tid, name, 1033)]
        struct.pack_into('<IIII', data, off, rva, size, 0, 0)
    for i in range(min(4, len(entries))):
        redirect(3, i + 1, icon_rvas[i], len(entries[i]['data']))
    redirect(14, 1, group_rva, len(group_data))
    redirect(16, 1, ver_rva, len(version_data))
    redirect(24, 1, man_rva, len(mani))

    # 2) 不追加目录条目：图标组声明 4 个尺寸，对应前 4 个原地重定向叶子槽，资源树零改动

    total_size = len(content)
    raw_size = align(total_size, fa)
    content += b'\0' * (raw_size - total_size)

    last_hdr = max(pe.sections, key=lambda s: s.get_file_offset())
    new_sec_off = last_hdr.get_file_offset() + 40
    assert new_sec_off + 40 <= pe.sections[0].PointerToRawData
    hdr = struct.pack('<8sIIIIIIHHI', b'.rsrc2\0\0', total_size, sec_va, raw_size, raw_off, 0, 0, 0, 0, 0x40000040)
    data[new_sec_off:new_sec_off + 40] = hdr
    pe.OPTIONAL_HEADER.SizeOfImage = align(sec_va + total_size, sa)
    pe.FILE_HEADER.NumberOfSections += 1
    redirected_offsets = set(leaves.values())
    for st in pe.__structures__:
        if st.get_file_offset() in redirected_offsets:
            continue  # 已重定向的资源 data entry，保留新值
        sb = st.__pack__()
        o = st.get_file_offset()
        if o + len(sb) <= len(data): data[o:o + len(sb)] = sb
    pe.close()
    with open(target, 'wb') as f:
        f.write(data)
        del data
        f.seek(raw_off)
        f.write(content)
    print('PATCHED3', target, os.path.getsize(target))

if __name__ == '__main__':
    main()