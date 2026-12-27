# -*- coding: utf-8 -*-
"""净盘卫士 · PE 资源后处理（rcedit 被安全软件拦截时的替代路径）
用 pefile 直接重写 exe 的 RT_ICON / RT_GROUP_ICON / RT_VERSION / RT_MANIFEST。
用法: python patch_exe.py <target.exe> <icon.ico> <manifest.xml>
"""
import sys, struct, os
import pefile

class LitePE(pefile.PE):
    """跳过大文件熵统计，避免内存爆炸"""
    def _calculate_entropy(self):
        self.entropy = 0.0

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
    v = (value + '\0').encode('utf-16-le')
    k = (key + '\0').encode('utf-16-le')
    val_len = len(v) // 2
    total = 6 + align(len(k)) + align(len(v))
    return struct.pack('<HHH', total, val_len, 1) + k + b'\0' * (align(len(k)) - len(k)) + v + b'\0' * (align(len(v)) - len(v))

def build_string_table(lang, strings):
    children = b''.join(build_version_string(k, v) for k, v in strings)
    k = ('%08x' % lang).encode('utf-16-le')
    total = 6 + align(len(k)) + len(children)
    return struct.pack('<HHH', total, 0, 1) + k + b'\0' * (align(len(k)) - len(k)) + children

def build_string_file_info(tables):
    children = b''.join(tables)
    k = 'StringFileInfo\0'.encode('utf-16-le')
    total = 6 + align(len(k)) + len(children)
    return struct.pack('<HHH', total, 0, 1) + k + b'\0' * (align(len(k)) - len(k)) + children

def build_var_file_info(lang, cp):
    val = struct.pack('<II', lang, cp)
    k = 'Translation\0'.encode('utf-16-le')
    total = 6 + align(len(k)) + len(val)
    return struct.pack('<HHH', total, len(val), 1) + k + b'\0' * (align(len(k)) - len(k)) + val

def build_var_file_info_wrapper(lang, cp):
    child = build_var_file_info(lang, cp)
    k = 'VarFileInfo\0'.encode('utf-16-le')
    total = 6 + align(len(k)) + len(child)
    return struct.pack('<HHH', total, 0, 1) + k + b'\0' * (align(len(k)) - len(k)) + child

def build_vs_versioninfo(strings, lang=0x0804, cp=1200):
    # VS_FIXEDFILEINFO: signature, structver, fileverMS/LS, prodverMS/LS, flags, mask, os, type, subtype, dateMS, dateLS
    fixed = struct.pack('<IIIIIIIIIIIII', 0xFEEF04BD, 0x00010000,
                        (1 << 16) | 0, 0, (1 << 16) | 0, 0,
                        0, 0, 0x00040004, 1, 0, 0, 0)
    children = build_string_file_info([build_string_table(lang, strings)]) + build_var_file_info_wrapper(lang, cp)
    k = 'VS_VERSION_INFO\0'.encode('utf-16-le')
    total = 6 + align(len(k)) + len(fixed) + len(children)
    return struct.pack('<HHH', total, len(fixed), 0) + k + b'\0' * (align(len(k)) - len(k)) + fixed + children

def build_group_icon(entries):
    hdr = struct.pack('<HHH', 0, 1, len(entries))
    body = b''
    for i, e in enumerate(entries):
        body += struct.pack('<BBBBHHIH', e['w'] % 256, e['h'] % 256, 0, 0,
                            e['planes'], e['bc'], len(e['data']), i + 1)
    return hdr + body

def main():
    target, ico, manifest = sys.argv[1], sys.argv[2], sys.argv[3]
    entries = parse_ico(ico)
    mani = open(manifest, 'rb').read()
    # 预扩展文件，确保 pefile 能解析即将新增的节（raw 末端超出原文件会被跳过）
    with open(target, 'ab') as f:
        f.write(b'\0' * (4 * 1024 * 1024))
    strings = [
        ('CompanyName', 'JingPan Tools'),
        ('FileDescription', '净盘卫士 · 强力清理版 —— C 盘强力清理与内存加速'),
        ('FileVersion', '1.0.0.0'),
        ('InternalName', 'JingPanGuardian'),
        ('LegalCopyright', 'Copyright © 2026 JingPan Tools'),
        ('LegalTrademarks', '净盘卫士'),
        ('OriginalFilename', 'JingPanGuardian.exe'),
        ('ProductName', '净盘卫士 · 强力清理版'),
        ('ProductVersion', '1.0.0.0'),
    ]
    version_data = build_vs_versioninfo(strings)

    pe = LitePE(target, fast_load=True)
    pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY['IMAGE_DIRECTORY_ENTRY_RESOURCE']])
    base = pe.OPTIONAL_HEADER.ImageBase
    # 收集现有资源（保留非替换类型）
    keep = {}   # type_id -> lang -> bytes
    remove_types = {3, 14, 16, 24}
    for e in pe.DIRECTORY_ENTRY_RESOURCE.entries:
        tid = e.id
        if tid in remove_types or tid is None:
            continue
        for d in e.directory.entries:
            name_or_id = d.id if d.id is not None else d.name
            for l in d.directory.entries:
                lang = l.id
                rva = l.data.struct.OffsetToData
                keep.setdefault(tid, []).append((name_or_id, lang, pe.get_data(rva, l.data.struct.Size)))
    # 新资源
    new = {}
    new[3] = [(i + 1, 1033, e['data']) for i, e in enumerate(entries)]
    new[14] = [(1, 1033, build_group_icon(entries))]
    new[16] = [(1, 1033, version_data)]
    new[24] = [(1, 1033, mani)]
    allres = {}
    for tid, lst in keep.items(): allres.setdefault(tid, []).extend(lst)
    for tid, lst in new.items(): allres.setdefault(tid, []).extend(lst)

    # 构建资源树（三级：type->name->lang），计算尺寸
    def leaf_size(data): return len(data)
    types = sorted(allres.keys(), key=lambda t: (isinstance(t, int), t if isinstance(t, int) else str(t)))
    # 先布局数据区
    orig = pe.__data__
    sec = max(pe.sections, key=lambda s: s.VirtualAddress + max(s.Misc_VirtualSize, s.SizeOfRawData))
    sec_va = align(sec.VirtualAddress + max(sec.Misc_VirtualSize, sec.SizeOfRawData), pe.OPTIONAL_HEADER.SectionAlignment)
    data_rva = sec_va  # 占位，dir_total 计算后重算
    leaf_meta = {}
    # 目录区
    name_entries = sum(len(set(n for n, l, d in allres[t])) for t in types)
    lang_entries = sum(len(allres[t]) for t in types)
    dir_size = 16 * (1 + 2 * len(types) + name_entries) + 8 * (name_entries + lang_entries) + 16 * lang_entries
    # name 字符串区（如有）
    name_strings = {}
    for t in types:
        for (n, l, d) in allres[t]:
            if isinstance(n, str):
                u = n.encode('utf-16-le')
                name_strings[n] = struct.pack('<H', len(n)) + u
    str_size = sum(align(len(v)) for v in name_strings.values())
    dir_total = align(dir_size + str_size, pe.OPTIONAL_HEADER.FileAlignment)
    # 数据区布局（dir_total 确定后）
    data_rva = sec_va + dir_total
    cur = data_rva
    for tid in types:
        for (name, lang, data) in sorted(allres[tid], key=lambda x: (isinstance(x[0], int), x[0] if isinstance(x[0], int) else str(x[0]), x[1])):
            leaf_meta[(tid, name, lang)] = (cur, len(data))
            cur = align(cur + len(data))
    data_total = cur - data_rva
    total_size = dir_total + data_total

    # 写入新节
    raw_size = align(total_size, pe.OPTIONAL_HEADER.FileAlignment)
    last_hdr = max(pe.sections, key=lambda s: s.get_file_offset())
    new_sec_off = last_hdr.get_file_offset() + 40
    # 确保有空间写节头
    assert new_sec_off + 40 <= pe.sections[0].PointerToRawData, 'no space for section header'
    name = b'.rsrc2\0\0'
    hdr = struct.pack('<8sIIIIIIHHI', name, total_size, sec_va, raw_size,
                      align(max(s.PointerToRawData + s.SizeOfRawData for s in pe.sections), pe.OPTIONAL_HEADER.FileAlignment),
                      0, 0, 0, 0, 0x40000040)
    # 节头直接写入自管缓冲（不经过 pefile.set_data_bytes，避免 mmap 指针冲突）
    data = bytearray(orig)
    data[new_sec_off:new_sec_off + 40] = hdr
    pe.OPTIONAL_HEADER.SizeOfImage = align(sec_va + total_size, pe.OPTIONAL_HEADER.SectionAlignment)
    pe.OPTIONAL_HEADER.SizeOfInitializedData += raw_size
    pe.FILE_HEADER.NumberOfSections += 1
    pe.OPTIONAL_HEADER.DATA_DIRECTORY[2].VirtualAddress = sec_va
    pe.OPTIONAL_HEADER.DATA_DIRECTORY[2].Size = dir_size + str_size
    # 构建目录字节
    buf = bytearray(dir_total)
    def put_dir(off, chars, nids, nnames):
        # IMAGE_RESOURCE_DIRECTORY: Characteristics, TimeDateStamp, Major, Minor, NumberOfNamed, NumberOfId (16B)
        struct.pack_into('<IIHHHH', buf, off, chars, 0, 0, 0, nnames, nids)
    root_off = 0
    put_dir(root_off, 0, len(types), 0)
    off = 16
    # 精确布局：root entries 紧跟 root header；type 子目录依次；name 子目录；lang entries
    type_dir_start = 16 + 8 * len(types) + 16 * len(types)
    name_dir_start = type_dir_start + 16 * len(types)
    lang_dir_start = name_dir_start + 16 * name_entries + 8 * lang_entries
    str_start = lang_dir_start + 16 * lang_entries
    assert str_start <= dir_total, (str_start, dir_total)
    # root（两遍：先算 type 目录动态偏移）
    type_offs = []
    t = type_dir_start
    for tid in types:
        type_offs.append(t)
        names = set(n for n, l, d in allres[tid])
        t += 16 + 8 * len(names)
    for i, tid in enumerate(types):
        struct.pack_into('<II', buf, 16 + i * 8, tid, 0x80000000 | type_offs[i])
    # type dirs（name/lang 目录按实际条目数动态布局，避免重叠）
    name_idx = 0
    lang_idx = 0
    str_off = str_start
    name_off_map = {}
    n_off = name_dir_start
    for i, tid in enumerate(types):
        t_off = type_offs[i]
        names = sorted(set(n for n, l, d in allres[tid]), key=lambda n: (isinstance(n, int), n if isinstance(n, int) else str(n)))
        put_dir(t_off, 0, len([n for n in names if isinstance(n, int)]), len([n for n in names if isinstance(n, str)]))
        for j, n in enumerate(names):
            e_off = t_off + 16 + 8 * j
            if isinstance(n, int):
                struct.pack_into('<II', buf, e_off, n, 0x80000000 | n_off)
            else:
                if n not in name_off_map:
                    name_off_map[n] = str_off
                    b = name_strings[n]
                    buf[str_off:str_off + len(b)] = b
                    str_off += align(len(b))
                struct.pack_into('<II', buf, e_off, 0x80000000 | name_off_map[n], 0x80000000 | n_off)
            langs = sorted(set(l for nn, l, d in allres[tid] if nn == n))
            put_dir(n_off, 0, len(langs), 0)
            for k, lang in enumerate(langs):
                l_off = n_off + 16 + 8 * k
                rva, size = leaf_meta[(tid, n, lang)]
                data_entry_off = lang_dir_start + 16 * lang_idx
                lang_idx += 1
                struct.pack_into('<II', buf, l_off, lang, data_entry_off)
                struct.pack_into('<IIII', buf, data_entry_off, rva, size, 0, 0)
            n_off += 16 + 8 * len(langs)
    assert n_off <= lang_dir_start, (n_off, lang_dir_start)
    assert lang_idx == lang_entries
    # 组装节内容（目录区 + 对齐数据区）
    data_area = bytearray()
    for tid in types:
        for (n, l, d) in sorted(allres[tid], key=lambda x: (isinstance(x[0], int), x[0] if isinstance(x[0], int) else str(x[0]), x[1])):
            rva, size = leaf_meta[(tid, n, l)]
            pad = rva - (data_rva + len(data_area))
            assert pad >= 0
            data_area += b'\0' * pad + d
    content = bytes(buf) + bytes(data_area)
    assert len(content) <= raw_size
    content += b'\0' * (raw_size - len(content))
    raw_off = align(max(s.PointerToRawData + s.SizeOfRawData for s in pe.sections), pe.OPTIONAL_HEADER.FileAlignment)
    # 更新节表指针（NumberOfSections 已加，pefile 写时会读 sections 列表？需手动追加节对象）
    pe.sections.append(pefile.SectionStructure(pe.__IMAGE_SECTION_HEADER_format__))
    ns = pe.sections[-1]
    ns.set_file_offset(new_sec_off)
    ns.Name = name
    ns.Misc = total_size
    ns.Misc_VirtualSize = total_size
    ns.VirtualAddress = sec_va
    ns.SizeOfRawData = raw_size
    ns.PointerToRawData = raw_off
    ns.PointerToRelocations = 0
    ns.PointerToLinenumbers = 0
    ns.NumberOfRelocations = 0
    ns.NumberOfLinenumbers = 0
    ns.Characteristics = 0x40000040
    pe.__structures__.append(ns)
    pe.FILE_HEADER.NumberOfSections = len(pe.sections)
    # 合成文件字节：structures 覆盖 + 新节头 + 追加内容
    for st in pe.__structures__:
        sb = st.__pack__()
        o = st.get_file_offset()
        if o + len(sb) <= len(data):
            data[o:o + len(sb)] = sb
    pe.close()
    with open(target, 'wb') as f:
        f.write(data)
        del data
        f.seek(raw_off)
        f.write(content)
    print('PATCHED', target, os.path.getsize(target))

if __name__ == '__main__':
    main()