let MENU_PERMS = {};

const PERM_GROUPS = [ {
  id: 'page_dashboard',
  name: 'หน้าหลักลงเวลา',
  icon: 'home',
  theme: 'blue',
  items: [ {
    id: 'dashboard',
    name: 'เข้าหน้าหลักลงเวลา',
    isSub: false
  }, {
    id: 'dashboard_view_all_shifts',
    name: 'ลงเวลาได้ทุกกะ (เห็นทั้ง 3 กะ)',
    isSub: true
  }, {
    id: 'dashboard_bypass_rules',
    name: 'ลงเวลาได้ไม่ติดเงื่อนไข (ไม่สนเวลาเปิด/ไม่สนตารางเวร)',
    isSub: true
  } ]
}, {
  id: 'page_breaktable',
  name: 'ตารางลงเวลาพัก (ใครลงกินข้าว)',
  icon: 'table_view',
  theme: 'cyan',
  items: [ {
    id: 'breaktable',
    name: 'เข้าหน้าตารางลงเวลาพัก',
    isSub: false
  }, {
    id: 'breaktable_export',
    name: 'โหลด Excel ทั้งวัน',
    isSub: true
  }, {
    id: 'schedule_delete_any',
    name: 'ลบรายการลงพักของคนอื่น',
    isSub: true
  } ]
}, {
  id: 'page_break_audit',
  name: 'ตรวจเวลาลุกจากที่นั่ง (Telegram)',
  icon: 'timer',
  theme: 'amber',
  items: [ {
    id: 'break_audit',
    name: 'เข้าหน้าตรวจเวลาลุกจากที่นั่ง',
    isSub: false
  }, {
    id: 'break_audit_export',
    name: 'โหลด CSV สรุปรายวัน',
    isSub: true
  } ]
}, {
  id: 'page_leave',
  name: 'หน้าวันหยุด / ลางาน',
  icon: 'event_busy',
  theme: 'rose',
  items: [ {
    id: 'leave',
    name: 'เข้าหน้าตารางวันหยุด',
    isSub: false
  }, {
    id: 'leave_request',
    name: 'กดจอง/ยกเลิก',
    isSub: true
  }, {
    id: 'leave_history',
    name: 'ดูประวัติ',
    isSub: true
  }, {
    id: 'leave_export',
    name: 'โหลด Excel',
    isSub: true
  }, {
    id: 'leave_view_any_month',
    name: 'ดูข้ามเดือน (ไม่ถูกล็อกเดือน)',
    isSub: true
  }, {
    id: 'leave_am',
    name: '[ดูหน้า] แท็บ AM',
    isSub: true
  }, {
    id: 'leave_od',
    name: '[ดูหน้า] แท็บ OD',
    isSub: true
  }, {
    id: 'leave_new',
    name: '[ดูหน้า] พนักงานใหม่',
    isSub: true
  }, {
    id: 'leave_trainer',
    name: '[ดูหน้า] ผู้สอน',
    isSub: true
  }, {
    id: 'leave_manage_am',
    name: '⚙️ จัดการ AM',
    isSub: true
  }, {
    id: 'leave_manage_od',
    name: '⚙️ จัดการ OD',
    isSub: true
  }, {
    id: 'leave_manage_new',
    name: '⚙️ จัดการ พนง.ใหม่',
    isSub: true
  }, {
    id: 'leave_manage_trainer',
    name: '⚙️ จัดการ ผู้สอน',
    isSub: true
  } ]
}, {
  id: 'page_gallery',
  name: 'คลังรูปภาพ',
  icon: 'photo_library',
  theme: 'pink',
  items: [ {
    id: 'gallery',
    name: 'เข้าหน้าคลังรูปภาพ',
    isSub: false
  }, {
    id: 'gallery_tab_bonus',
    name: 'ดูแท็บ "โบนัสไทม์"',
    isSub: true
  }, {
    id: 'gallery_tab_reach',
    name: 'ดูแท็บ "รีชเมนู"',
    isSub: true
  }, {
    id: 'gallery_tab_card',
    name: 'ดูแท็บ "การ์ดเมนู"',
    isSub: true
  }, {
    id: 'gallery_tab_logo',
    name: 'ดูแท็บ "LOGO"',
    isSub: true
  }, {
    id: 'gallery_tab_promo',
    name: 'ดูแท็บ "รูปโพสโปรโมท"',
    isSub: true
  }, {
    id: 'gallery_upload',
    name: 'อัปโหลดรูปภาพ',
    isSub: true
  }, {
    id: 'gallery_delete',
    name: 'ลบรูปภาพ',
    isSub: true
  }, {
    id: 'gallery_rename',
    name: 'เปลี่ยนชื่อรูป',
    isSub: true
  } ]
}, {
  id: 'page_logo_editor',
  name: 'แต่งรูป / เปลี่ยนโลโก้',
  icon: 'photo_filter',
  theme: 'fuchsia',
  items: [ {
    id: 'logo_editor',
    name: 'เข้าหน้าแต่งรูป',
    isSub: false
  }, {
    id: 'logo_editor_erase',
    name: 'ลบโลโก้เดิม (เติมพื้นที่)',
    isSub: true
  }, {
    id: 'logo_editor_add_logo',
    name: 'ใส่โลโก้ใหม่',
    isSub: true
  }, {
    id: 'logo_editor_download',
    name: 'ดาวน์โหลดรูปที่แต่ง',
    isSub: true
  } ]
}, {
  id: 'page_password',
  name: 'รหัสผ่าน',
  icon: 'vpn_key',
  theme: 'amber',
  items: [ {
    id: 'password',
    name: 'เข้าหน้าจัดการรหัสผ่าน',
    isSub: false
  }, {
    id: 'password_view_all',
    name: 'ดูรหัสผ่านของพนักงานทุกคน',
    isSub: true
  } ]
}, {
  id: 'page_sop',
  name: 'คู่มือการทำงาน (OD)',
  icon: 'rule_folder',
  theme: 'rose',
  items: [ {
    id: 'sop',
    name: 'เข้าหน้าคู่มือ SOP',
    isSub: false
  }, {
    id: 'sop_manage',
    name: 'เพิ่ม/แก้/ลบ กฎ',
    isSub: true
  }, {
    id: 'sop_send_tg',
    name: 'ส่งกฎเข้า Telegram',
    isSub: true
  } ]
}, {
  id: 'page_sheet',
  name: 'ตารางรวมงาน',
  icon: 'table_view',
  theme: 'emerald',
  items: [ {
    id: 'sheet',
    name: 'เข้าตารางรวมงาน',
    isSub: false
  }, {
    id: 'sheet_manage',
    name: 'เพิ่ม/แก้/ลบ ลิงก์',
    isSub: true
  } ]
}, {
  id: 'page_withdrawal_report',
  name: 'รับเคส Telegram',
  icon: 'receipt_long',
  theme: 'emerald',
  items: [ {
    id: 'withdrawal_report',
    name: 'เข้าหน้ารับเคส Telegram',
    isSub: false
  }, {
    id: 'withdrawal_report_stats',
    name: 'ดูแท็บ สถิติ',
    isSub: true
  }, {
    id: 'withdrawal_report_summary',
    name: 'ดูแท็บ สรุปรวม',
    isSub: true
  }, {
    id: 'withdrawal_report_log',
    name: 'ดูแท็บ Log',
    isSub: true
  }, {
    id: 'withdrawal_report_bot',
    name: 'ดูแท็บ บอท (ตั้งค่า)',
    isSub: true
  }, {
    id: 'withdrawal_report_export',
    name: 'โหลด Excel',
    isSub: true
  } ]
}, {
  id: 'page_swap',
  name: 'สลับกะการทำงาน',
  icon: 'swap_horiz',
  theme: 'orange',
  items: [ {
    id: 'swap',
    name: 'เข้าหน้าสลับกะการทำงาน',
    isSub: false
  }, {
    id: 'swap_manage',
    name: 'แอดมินจัดการสลับกะ',
    isSub: true
  } ]
}, {
  id: 'page_slip_check',
  name: 'ตรวจสอบสลิป',
  icon: 'qr_code_scanner',
  theme: 'blue',
  items: [ {
    id: 'slip_check',
    name: 'เข้าหน้าตรวจสอบสลิป',
    isSub: false
  }, {
    id: 'slip_check_delete',
    name: 'ลบประวัติสลิป',
    isSub: true
  } ]
}, {
  id: 'page_adjust',
  name: 'ปรับยอดเข้าบริษัท (เลข BD / MKD)',
  icon: 'account_balance_wallet',
  theme: 'cyan',
  items: [ {
    id: 'adjust',
    name: 'เข้าหน้าปรับยอดเข้าบริษัท (ดูรายการ)',
    isSub: false
  }, {
    id: 'adjust_review',
    name: 'กด "ตรวจสอบแล้ว" / "มอบหมายงาน"',
    isSub: true
  }, {
    id: 'adjust_settings',
    name: 'ตั้งค่าตัวขึ้นต้นเลข + กลุ่ม Telegram ของแต่ละเว็บ',
    isSub: true
  } ]
}, {
  id: 'page_cheater',
  name: 'ข้อมูลคนโกง (IP / FP)',
  icon: 'gpp_bad',
  theme: 'red',
  items: [ {
    id: 'cheater',
    name: 'เข้าหน้าข้อมูลคนโกง (ดูและค้นหา)',
    isSub: false
  }, {
    id: 'cheater_edit',
    name: 'เพิ่ม / แก้ไข / ลบ ข้อมูลคนโกง',
    isSub: true
  } ]
}, {
  id: 'page_roster',
  name: 'จัดหน้าที่ / เวร',
  icon: 'view_agenda',
  theme: 'indigo',
  items: [ {
    id: 'roster',
    name: 'เข้าหน้าจัดหน้าที่ / เวร',
    isSub: false
  }, {
    id: 'duty_manage_am',
    name: '⚙️ จัดการแท็บ AM',
    isSub: true
  }, {
    id: 'duty_manage_od',
    name: '⚙️ จัดการแท็บ OD',
    isSub: true
  }, {
    id: 'duty_manage_amql',
    name: '⚙️ จัดการแท็บผู้สอน AM',
    isSub: true
  }, {
    id: 'duty_manage_odql',
    name: '⚙️ จัดการแท็บผู้สอน OD',
    isSub: true
  }, {
    id: 'duty_manage',
    name: '⚙️ จัดการทุกแท็บ (รวม)',
    isSub: true
  }, {
    id: 'roster_manage',
    name: 'จัดการทุกแท็บ: สุ่ม / แก้ตาราง / ตั้งจำนวน / สิทธิ์เว็บ / ตั้งค่าแท็บ (หรือใช้ "จัดการของ AM/OD/…" ของหน้าเดิมเฉพาะแท็บนั้น)',
    isSub: true
  } ]
}, {
  id: 'page_telegram',
  name: 'กลุ่มงาน Telegram',
  icon: 'near_me',
  theme: 'sky',
  items: [ {
    id: 'telegram',
    name: 'เข้าหน้ากลุ่มงาน Telegram',
    isSub: false
  }, {
    id: 'telegram_manage',
    name: 'จัดการลิงก์กลุ่มงาน (ปุ่มแอดมิน)',
    isSub: true
  } ]
}, {
  id: 'page_files',
  name: 'คลังไฟล์ / โปรแกรม',
  icon: 'folder_zip',
  theme: 'teal',
  items: [ {
    id: 'files',
    name: 'เข้าหน้าคลังไฟล์ / โปรแกรม',
    isSub: false
  }, {
    id: 'files_manage',
    name: 'แอดมินคลังไฟล์',
    isSub: true
  } ]
}, {
  id: 'page_od_config',
  name: 'OD Form Bot (ตั้งค่าส่วนขยาย)',
  icon: 'extension',
  theme: 'indigo',
  items: [ {
    id: 'od_config',
    name: 'เข้าหน้าตั้งค่า OD Form Bot',
    isSub: false
  } ]
}, {
  id: 'page_summary',
  name: 'สรุปยอดทำรายการ',
  icon: 'query_stats',
  theme: 'purple',
  items: [ {
    id: 'summary',
    name: 'เข้าหน้าสรุปยอดทำรายการ',
    isSub: false
  } ]
}, {
  id: 'page_fine',
  name: 'ระบบใบปรับ',
  icon: 'gavel',
  theme: 'red',
  items: [ {
    id: 'fine',
    name: 'เข้าระบบใบปรับพนักงาน',
    isSub: false
  }, {
    id: 'fine_manage',
    name: 'ออกใบปรับ / จัดการกฎ',
    isSub: true
  }, {
    id: 'fine_view_all',
    name: 'ดูตารางของทุกคน',
    isSub: true
  }, {
    id: 'fine_stats',
    name: 'ดูหน้าสถิติ',
    isSub: true
  } ]
}, {
  id: 'page_staff_record',
  name: 'ประวัติพนักงาน',
  icon: 'assignment_ind',
  theme: 'amber',
  items: [ {
    id: 'staff_record',
    name: 'เข้าหน้าประวัติพนักงาน',
    isSub: false
  }, {
    id: 'staff_record_add',
    name: 'ลงประวัติ',
    isSub: true
  }, {
    id: 'staff_record_edit',
    name: 'แก้ไขประวัติที่ลงไปแล้ว',
    isSub: true
  }, {
    id: 'staff_record_delete',
    name: 'ลบประวัติ',
    isSub: true
  }, {
    id: 'staff_record_view_all',
    name: 'ดูของทุกคน (ไม่ติก = เห็นเฉพาะของตัวเอง)',
    isSub: true
  }, {
    id: 'staff_record_topics',
    name: 'แก้หัวข้อเรื่องที่ผิด',
    isSub: true
  }, {
    id: 'staff_record_log',
    name: 'ดูประวัติการใช้งาน (ใครลง/แก้/ลบ)',
    isSub: true
  } ]
}, {
  id: 'page_kbiz',
  name: 'จัดการบอท K BIZ',
  icon: 'smart_toy',
  theme: 'emerald',
  items: [ {
    id: 'kbiz',
    name: 'เข้าหน้าจัดการบอท K BIZ',
    isSub: false
  } ]
}, {
  id: 'page_ip_check',
  name: 'ตรวจสอบ IP พนักงาน',
  icon: 'public',
  theme: 'cyan',
  items: [ {
    id: 'ip_check',
    name: 'เข้าหน้าตรวจสอบ IP พนักงาน',
    isSub: false
  }, {
    id: 'ip_view',
    name: 'ดู IP พนักงานคนอื่น',
    isSub: true
  } ]
}, {
  id: 'page_discord',
  name: 'เครื่องมือ DISCORD',
  icon: 'discord',
  theme: 'indigo',
  items: [ {
    id: 'discord',
    name: 'เข้าหน้าต่างระบบ DISCORD',
    isSub: false
  }, {
    id: 'ds_move',
    name: 'ย้ายห้อง',
    isSub: true
  }, {
    id: 'ds_checkin',
    name: 'เช็คชื่อ',
    isSub: true
  }, {
    id: 'ds_manage',
    name: 'ฐานข้อมูล DS',
    isSub: true
  }, {
    id: 'ds_log',
    name: 'ดูประวัติ DS',
    isSub: true
  }, {
    id: 'ds_tts',
    name: 'ศูนย์เสียง (TTS)',
    isSub: true
  }, {
    id: 'ds_chatcount',
    name: 'นับแชท',
    isSub: true
  } ]
}, {
  id: 'page_admin',
  name: 'เครื่องมือผู้จัดการ',
  icon: 'manage_accounts',
  theme: 'red',
  items: [ {
    id: 'admin',
    name: 'เข้าเครื่องมือผู้จัดการ (Admin)',
    isSub: false
  }, {
    id: 'ip_allow',
    name: 'ตั้งค่า IP ที่อนุญาต',
    isSub: false
  }, {
    id: 'admin_settings',
    name: 'ตั้งค่าระบบ',
    isSub: true
  }, {
    id: 'admin_users',
    name: 'จัดการพนักงาน',
    isSub: true
  }, {
    id: 'admin_perms',
    name: 'สิทธิ์เมนู',
    isSub: true
  }, {
    id: 'admin_info',
    name: 'ประวัติจัดหน้าที่',
    isSub: true
  }, {
    id: 'admin_logs',
    name: 'ประวัติระบบ (ปุ่มซ้ายล่าง)',
    isSub: true
  }, {
    id: 'bell',
    name: 'เข้าหน้ากระดิ่งเรียกพนักงาน',
    isSub: false
  }, {
    id: 'bell_ring',
    name: 'กดเรียกกระดิ่ง',
    isSub: true
  }, {
    id: 'bell_history',
    name: 'ดูประวัติ + ดาวน์โหลด CSV',
    isSub: true
  }, {
    id: 'bell_app_update',
    name: 'อัปโหลดเวอร์ชันใหม่ของแอปพนักงาน',
    isSub: true
  }, {
    id: 'bell_sound',
    name: 'เปลี่ยนเสียงเตือนกระดิ่ง',
    isSub: true
  }, {
    id: 'oa_chat',
    name: 'เข้าหน้าตรวจนับแชท LINE OA',
    isSub: false
  }, {
    id: 'oa_chat_export',
    name: 'ดาวน์โหลด CSV แชท LINE OA',
    isSub: true
  } ]
} ];

const PERM_THEME_HEX = {
  blue: '#3b82f6',
  rose: '#f43f5e',
  pink: '#ec4899',
  amber: '#f59e0b',
  green: '#22c55e',
  orange: '#f97316',
  indigo: '#6366f1',
  sky: '#0ea5e9',
  emerald: '#10b981',
  purple: '#a855f7',
  red: '#ef4444',
  teal: '#14b8a6',
  cyan: '#06b6d4',
  fuchsia: '#d946ef'
};

window.permUI = window.permUI || {
  dept: null,
  draft: [],
  dirty: false
};

function _permReadMenuPerms() {
  try {
    if (typeof SETTINGS['dept_menu_rules'] === 'string') MENU_PERMS = JSON.parse(SETTINGS['dept_menu_rules']); else if (SETTINGS['dept_menu_rules']) MENU_PERMS = SETTINGS['dept_menu_rules']; else MENU_PERMS = {};
  } catch (e) {
    MENU_PERMS = {};
  }
}

function _permSaveSel() {
  try {
    window.safeSetItem('perm_ui_sel', JSON.stringify({
      dept: permUI.dept
    }));
  } catch (e) {}
}

window._permDeptBusy = function() {
  if (!window.sysRequireAdmin()) return true;
  if (!window.permUI.dirty && !window._dl.dirty) return false;
  Swal.fire('มีการแก้ไขค้างอยู่', 'บันทึกหรือยกเลิกสิทธิ์เมนู / รายการแผนกที่แก้ค้างไว้ก่อน', 'warning');
  return true;
};
window._permDeptSave = async function() {
  if (!window._dl.dirty) return;
  await window.saveDeptList();
  if (window._dl.dirty) window.discardDeptList();
};
window.permDeptAdd = async function() {
  if (window._permDeptBusy()) return;
  await window.addDept();
  await window._permDeptSave();
};
window.permDeptDel = async function(dept) {
  if (window._permDeptBusy()) return;
  window.discardDeptList();
  const i = window._dlWork().findIndex((d => d._orig === dept));
  const b = document.querySelector(`#deptListContainer .dl-row[data-i="${i}"] button[data-act="del"]`);
  if (!b) return;
  b.click();
  await window._permDeptSave();
};
window.permSwitch = async function(dept) {
  if (window.permUI.dirty) {
    const r = await Swal.fire({
      title: 'ยังไม่ได้บันทึก',
      text: 'สิทธิ์ชุดนี้มีการแก้ไขค้างอยู่ ถ้าสลับไปชุดอื่นตอนนี้ ที่แก้ไว้จะหายนะ',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'สลับเลย (ทิ้งที่แก้)',
      cancelButtonText: 'อยู่ก่อน เดี๋ยวกดบันทึก',
      confirmButtonColor: '#ef4444'
    });
    if (!r.isConfirmed) return;
  }
  window.permUI.dept = dept;
  window.permUI.dirty = false;
  _permSaveSel();
  renderPermsTable();
};

window.permToggleItem = function(itemId, checked) {
  const d = window.permUI.draft;
  if (checked) {
    if (!d.includes(itemId)) d.push(itemId);
  } else {
    const i = d.indexOf(itemId);
    if (i > -1) d.splice(i, 1);
  }
  window.permUI.dirty = true;
  _permRefreshCounts();
};

window.permGroupSetAll = function(groupId, on) {
  const g = PERM_GROUPS.find((x => x.id === groupId));
  if (!g) return;
  g.items.forEach((item => {
    const cb = document.getElementById('permCb_' + item.id);
    if (cb) cb.checked = !!on;
    const d = window.permUI.draft;
    if (on) {
      if (!d.includes(item.id)) d.push(item.id);
    } else {
      const i = d.indexOf(item.id);
      if (i > -1) d.splice(i, 1);
    }
  }));
  window.permUI.dirty = true;
  _permRefreshCounts();
};

window.permCopyFrom = async function(srcKey) {
  if (!srcKey) return;
  const srcPerms = MENU_PERMS[srcKey] || [];
  const r = await Swal.fire({
    title: 'คัดลอกสิทธิ์?',
    html: `เอาสิทธิ์ทั้งหมดของ <b class="text-blue-400">${srcKey.replace('_', ' · ')}</b> (${srcPerms.length} รายการ)<br>มาทับชุด <b class="text-emerald-400">${permUI.dept}</b> ที่เปิดอยู่`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: 'คัดลอกเลย',
    cancelButtonText: 'ยกเลิก'
  });
  document.getElementById('permCopySelect').value = '';
  if (!r.isConfirmed) return;
  window.permUI.draft = [ ...srcPerms ];
  window.permUI.dirty = true;
  _permRenderGroups();
  _permRefreshCounts();
};

window.permFilter = function(q) {
  q = (q || '').toLowerCase().trim();
  document.querySelectorAll('.perm-group-card').forEach((card => {
    card.style.display = !q || (card.getAttribute('data-search') || '').includes(q) ? '' : 'none';
  }));
};

function _permRefreshCounts() {
  const d = window.permUI.draft;
  let total = 0, all = 0;
  PERM_GROUPS.forEach((g => {
    const n = g.items.filter((i => d.includes(i.id))).length;
    total += n;
    all += g.items.length;
    const badge = document.getElementById('permCnt_' + g.id);
    if (badge) {
      badge.textContent = n + '/' + g.items.length;
      badge.className = 'pm-cnt' + (n === g.items.length ? ' full' : n > 0 ? ' some' : '');
    }
  }));
  const totalEl = document.getElementById('permTotalCnt');
  if (totalEl) totalEl.textContent = total;
  const bar = document.getElementById('permTotalBar');
  if (bar) bar.style.width = (all ? Math.round(total / all * 100) : 0) + '%';
  const dirtyEl = document.getElementById('permDirtyHint');
  if (dirtyEl) dirtyEl.style.display = window.permUI.dirty ? 'flex' : 'none';
  const saveBtn = document.getElementById('permSaveBtn');
  if (saveBtn) saveBtn.classList.toggle('dirty', !!window.permUI.dirty);
}

function _permRenderGroups() {
  const grid = document.getElementById('permGroupsGrid');
  if (!grid) return;
  const d = window.permUI.draft;
  let html = '';
  PERM_GROUPS.forEach((g => {
    const hex = PERM_THEME_HEX[g.theme] || PERM_THEME_HEX['blue'];
    const searchText = (g.name + ' ' + g.items.map((i => i.name)).join(' ')).toLowerCase();
    const n = g.items.filter((i => d.includes(i.id))).length;
    const cntCls = 'pm-cnt' + (n === g.items.length ? ' full' : n > 0 ? ' some' : '');
    let itemsHtml = '';
    const sw = id => `<label class="pm-cell"><input type="checkbox" id="permCb_${id}" class="perm-sw-input" ${d.includes(id) ? 'checked' : ''} onchange="permToggleItem('${id}', this.checked)"><span class="perm-sw"></span></label>`;
    const pairs = g.items.some((i => i.id === 'leave_am')) ? _permLeavePairs(g) : null;
    const pairIds = new Set(pairs ? pairs.flatMap((x => [ x.v, x.m ])) : []);
    g.items.forEach((item => {
      if (pairIds.has(item.id)) return;
      const on = d.includes(item.id);
      itemsHtml += `\n                <label class="perm-row ${item.isSub ? 'perm-row-sub' : 'perm-row-main'}">\n                    <span class="perm-row-name">${item.name}</span>\n                    <input type="checkbox" id="permCb_${item.id}" class="perm-sw-input" ${on ? 'checked' : ''}\n                           onchange="permToggleItem('${item.id}', this.checked)">\n                    <span class="perm-sw"></span>\n                </label>`;
    }));
    if (pairs) {
      itemsHtml += `<div class="pm-mx"><div class="pm-mx-h"><span>แท็บแผนก</span><span>ดูแท็บ</span><span>จัดการ</span></div>${pairs.map((x => `<div class="pm-mx-r"><span class="pm-mx-n"><i style="background:${x.c}"></i>${x.label}</span>${sw(x.v)}${sw(x.m)}</div>`)).join('')}<div class="pm-mx-f"><button type="button" class="pm-link" onclick="permLeaveCol('v', true)">ดูได้ทุกแท็บ</button><button type="button" class="pm-link" onclick="permLeaveCol('m', true)">จัดการได้ทุกแท็บ</button><button type="button" class="pm-link" onclick="permLeaveCol('all', false)">ล้างตาราง</button></div></div>`;
    }
    const collapsed = (window._permCollapsed || new Set).has(g.id);
    html += `\n            <div class="perm-group-card${collapsed ? ' pm-col' : ''}" data-search="${searchText}" data-gid="${g.id}" style="--gc:${hex}">\n                <div class="pm-gh" onclick="permToggleCollapse('${g.id}')" title="กดเพื่อย่อ/ขยาย">\n                    <span class="pm-gi"><span class="material-icons">${g.icon}</span></span>\n                    <span class="pm-gn">${g.name}</span>\n                    <span id="permCnt_${g.id}" class="${cntCls}">${n}/${g.items.length}</span>\n                    <span class="material-icons pm-chev">expand_more</span>\n                </div>\n                <div class="pm-gb">${itemsHtml}</div>\n                <div class="pm-gf">\n                    <button type="button" onclick="permGroupSetAll('${g.id}', true)" class="pm-link on"><span class="material-icons">done_all</span>เปิดทั้งหมวด</button>\n                    <button type="button" onclick="permGroupSetAll('${g.id}', false)" class="pm-link"><span class="material-icons">remove_done</span>ปิดทั้งหมวด</button>\n                </div>\n            </div>`;
  }));
  grid.innerHTML = html;
}

function _permLeavePairs(g) {
  const has = id => g.items.some((i => i.id === id));
  const _lbl = pm => window.getDepts().filter((d => d.perm === pm)).map((d => d.label)).join(' / ');
  const base = [ [ _lbl('am') || 'AM', 'leave_am', 'leave_manage_am', '#e11d48' ], [ _lbl('od') || 'OD', 'leave_od', 'leave_manage_od', '#c026d3' ], [ _lbl('trainer') || 'ผู้สอน', 'leave_trainer', 'leave_manage_trainer', '#6366f1' ], [ 'พนักงานใหม่', 'leave_new', 'leave_manage_new', '#f59e0b' ] ];
  const out = base.filter((x => has(x[1]) && has(x[2]))).map((x => ({
    label: x[0],
    v: x[1],
    m: x[2],
    c: x[3]
  })));
  g.items.filter((i => /^leave_view_/.test(i.id))).forEach((i => {
    const k = i.id.replace('leave_view_', '');
    if (!has(`leave_manage_${k}`)) return;
    const label = String(i.name || '').replace('[ดูหน้า] แท็บ ', '');
    out.push({
      label: label,
      v: i.id,
      m: `leave_manage_${k}`,
      c: window.deptMode(k.toUpperCase()) === 'od' ? '#c026d3' : '#e11d48'
    });
  }));
  return out;
}

window.permLeaveCol = function(col, on) {
  const g = PERM_GROUPS.find((x => x.items.some((i => i.id === 'leave_am'))));
  if (!g) return;
  _permLeavePairs(g).forEach((x => {
    const ids = col === 'v' ? [ x.v ] : col === 'm' ? [ x.m ] : [ x.v, x.m ];
    ids.forEach((id => {
      const cb = document.getElementById('permCb_' + id);
      if (cb && cb.checked !== on) {
        cb.checked = on;
        window.permToggleItem(id, on);
      }
    }));
  }));
};

window.permToggleCollapse = function(gid) {
  const set = window._permCollapsed = window._permCollapsed || new Set;
  if (set.has(gid)) set.delete(gid); else set.add(gid);
  const card = document.querySelector(`#permGroupsGrid [data-gid="${gid}"]`);
  if (card) card.classList.toggle('pm-col', set.has(gid));
  try {
    localStorage.setItem('perm_ui_col', JSON.stringify([ ...set ]));
  } catch (e) {}
};

window.permCollapseAll = function(on) {
  const set = window._permCollapsed = new Set(on ? PERM_GROUPS.map((g => g.id)) : []);
  document.querySelectorAll('#permGroupsGrid [data-gid]').forEach((c => c.classList.toggle('pm-col', set.has(c.dataset.gid))));
  try {
    localStorage.setItem('perm_ui_col', JSON.stringify([ ...set ]));
  } catch (e) {}
};

window.syncLeaveDeptPermItems = function() {
  const g = PERM_GROUPS.find((x => x.items.some((i => i.id === 'leave_am'))));
  if (!g) return;
  // แผนกจากรายการแผนก: แผนกที่ใช้ชุดสิทธิ์เดิม (am/od/trainer) → ตั้งชื่อตามแผนก · แผนกใหม่ → สร้างสิทธิ์ดู/จัดการของตัวเอง
  const defs = window.getDepts();
  g.items = g.items.filter((i => !/^leave_(view|manage)_dyn_/.test(i.id) && !(i._dyn)));
  const viewAt = g.items.findIndex((i => i.id === 'leave_trainer')) + 1;
  const extra = defs.filter((d => !d.perm));
  const viewItems = extra.map((d => ({ id: `leave_view_${window.deptPermKey(d.id)}`, name: `[ดูหน้า] แท็บ ${d.label}`, isSub: true, _dyn: true })));
  g.items.splice(viewAt, 0, ...viewItems);
  const manageItems = extra.map((d => ({ id: `leave_manage_${window.deptPermKey(d.id)}`, name: `⚙️ จัดการ ${d.label}`, isSub: true, _dyn: true })));
  g.items.push(...manageItems);
  const lbl = pm => defs.filter((d => d.perm === pm)).map((d => d.label)).join(' / ');
  const setName = (id, name) => { const it = g.items.find((i => i.id === id)); if (it && name) it.name = name; };
  setName('leave_am', `[ดูหน้า] แท็บ ${lbl('am')}`); setName('leave_manage_am', `⚙️ จัดการ ${lbl('am')}`);
  setName('leave_od', `[ดูหน้า] แท็บ ${lbl('od')}`); setName('leave_manage_od', `⚙️ จัดการ ${lbl('od')}`);
  setName('leave_trainer', `[ดูหน้า] ${lbl('trainer') || 'ผู้สอน'}`); setName('leave_manage_trainer', `⚙️ จัดการ ${lbl('trainer') || 'ผู้สอน'}`);
};

window.renderPermsTable = function() {
  window.syncLeaveDeptPermItems();
  if (!window._permCollapsed) {
    try {
      window._permCollapsed = new Set(JSON.parse(localStorage.getItem('perm_ui_col') || '[]'));
    } catch (e) {
      window._permCollapsed = new Set;
    }
  }
  _permReadMenuPerms();
  const root = document.getElementById('permBuilderRoot');
  if (!root) return;
  const depts = window.getDeptIds();
  if (!permUI.dept) {
    try {
      const saved = JSON.parse(localStorage.getItem('perm_ui_sel') || '{}');
      if (saved.dept) permUI.dept = saved.dept;
    } catch (e) {}
  }
  if (!depts.includes(permUI.dept)) permUI.dept = depts[0] || window.defaultDeptId();
  const key = permUI.dept;
  permUI.draft = [ ...MENU_PERMS[key] || [] ];
  permUI.dirty = false;
  const allItems = PERM_GROUPS.reduce(((n, g) => n + g.items.length), 0);
  let deptList = '';
  depts.forEach((dept => {
    const active = dept === permUI.dept;
    const cnt = (MENU_PERMS[dept] || []).length;
    deptList += `\n            <div class="pm-dept ${active ? 'active' : ''}" onclick="permSwitch('${dept}')" title="ตั้งสิทธิ์ของแผนก ${window.deptLabel(dept)} (${dept})">\n                <span class="pm-dn">${window.deptLabel(dept)}</span>${active ? `<button type="button" class="pm-ddel" title="ลบแผนก ${window.deptLabel(dept)}" aria-label="ลบแผนก ${window.deptLabel(dept)}" onclick="event.stopPropagation();permDeptDel('${dept}')"><span class="material-icons">delete_outline</span></button>` : ''}\n                <span class="pm-dc">${cnt}</span>\n            </div>`;
  }));
  let copyOpts = '<option value="">คัดลอกสิทธิ์จากแผนกอื่น…</option>';
  Object.keys(MENU_PERMS).sort().forEach((k => {
    if (k !== key && Array.isArray(MENU_PERMS[k]) && MENU_PERMS[k].length > 0) {
      copyOpts += `<option value="${k}">${k.replace('_', ' · ')} (${MENU_PERMS[k].length} รายการ)</option>`;
    }
  }));
  const pct = allItems ? Math.round(permUI.draft.length / allItems * 100) : 0;
  root.innerHTML = `\n    <style>\n        #permBuilderRoot .pm-wrap{display:grid;grid-template-columns:220px minmax(0,1fr);gap:16px;align-items:start}\n        \n        #permBuilderRoot .pm-side{position:sticky;top:8px;display:flex;flex-direction:column;gap:4px;padding:8px;border-radius:14px;background:var(--k-panel2);border:1px solid var(--k-line)}\n        #permBuilderRoot .pm-side-h{font-size:11px;font-weight:800;color:var(--k-mute);padding:4px 6px 6px}\n        #permBuilderRoot .pm-dept{display:flex;align-items:center;gap:8px;height:40px;padding:0 8px 0 12px;border-radius:10px;cursor:pointer;color:var(--k-tx2);border:1px solid transparent;transition:background .15s,border-color .15s}\n        #permBuilderRoot .pm-dept:hover{background:var(--k-btn-h)}\n        #permBuilderRoot .pm-dept.active{background:var(--k-gold);color:var(--k-gold-ink);box-shadow:0 4px 12px rgba(232,193,90,.25)}\n        #permBuilderRoot .pm-dn{font-size:13px;font-weight:900;letter-spacing:.03em;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n        #permBuilderRoot .pm-dc{font-size:10.5px;font-weight:800;padding:1px 7px;border-radius:999px;background:var(--k-btn);border:1px solid var(--k-line2);color:var(--k-mute);font-variant-numeric:tabular-nums}\n        #permBuilderRoot .pm-dept.active .pm-dc{background:rgba(27,20,6,.12);border-color:rgba(27,20,6,.2);color:var(--k-gold-ink)}\n        #permBuilderRoot .pm-dt{display:flex;gap:2px;opacity:0;transition:opacity .15s}\n        #permBuilderRoot .pm-dept:hover .pm-dt,#permBuilderRoot .pm-dept.active .pm-dt{opacity:1}\n        #permBuilderRoot .pm-dt button{width:24px;height:24px;border-radius:7px;display:flex;align-items:center;justify-content:center;color:inherit;background:transparent;border:0;cursor:pointer}\n        #permBuilderRoot .pm-dt button:hover{background:rgba(127,127,127,.18)}\n        #permBuilderRoot .pm-dt button.del:hover{background:#ef4444;color:#fff}\n        #permBuilderRoot .pm-dt .material-icons{font-size:15px}\n        #permBuilderRoot .pm-add{display:flex;gap:6px;margin-top:6px;padding-top:8px;border-top:1px solid var(--k-line)}\n        #permBuilderRoot .pm-add input{flex:1;min-width:0;height:34px;padding:0 10px;border-radius:9px;background:var(--k-field);border:1px solid var(--k-line2);color:var(--k-tx);font-size:12.5px;font-weight:700;outline:none}\n        #permBuilderRoot .pm-add input:focus{border-color:var(--k-gold)}\n        #permBuilderRoot .pm-add button{width:34px;height:34px;flex:none;border-radius:9px;border:1px solid var(--k-line3);background:var(--k-btn);color:var(--k-gold-tx);cursor:pointer;display:flex;align-items:center;justify-content:center}\n        #permBuilderRoot .pm-add button:hover{background:var(--k-btn-h)}\n        \n        #permBuilderRoot .pm-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}\n        #permBuilderRoot .pm-now{display:flex;flex-direction:column;gap:5px;min-width:200px;margin-right:auto}\n        #permBuilderRoot .pm-now b{font-size:15px;font-weight:900;color:var(--k-tx-strong)}\n        #permBuilderRoot .pm-now b span{color:var(--k-gold-tx)}\n        #permBuilderRoot .pm-meter{display:flex;align-items:center;gap:8px;font-size:11.5px;font-weight:700;color:var(--k-mute)}\n        #permBuilderRoot .pm-meter i{display:block;width:140px;height:5px;border-radius:5px;background:var(--k-line);overflow:hidden}\n        #permBuilderRoot .pm-meter i em{display:block;height:100%;background:var(--k-gold);border-radius:5px;transition:width .2s}\n        #permBuilderRoot .pm-in{height:36px;padding:0 11px;border-radius:10px;background:var(--k-field);border:1px solid var(--k-line2);color:var(--k-tx);font-size:12.5px;font-weight:700;outline:none}\n        #permBuilderRoot .pm-in:focus{border-color:var(--k-gold);box-shadow:0 0 0 3px rgba(232,193,90,.15)}\n        #permBuilderRoot .pm-search{position:relative}\n        #permBuilderRoot .pm-search .material-icons{position:absolute;left:10px;top:50%;transform:translateY(-50%);font-size:17px;color:var(--k-mute);pointer-events:none}\n        #permBuilderRoot .pm-search .pm-in{padding-left:32px;width:220px}\n        \n        #permBuilderRoot #permGroupsGrid{column-count:2;column-gap:12px}\n        @media (min-width:1500px){ #permBuilderRoot #permGroupsGrid{column-count:3} }\n        #permBuilderRoot .perm-group-card{break-inside:avoid;margin-bottom:12px;border-radius:14px;background:var(--k-card);border:1px solid var(--k-line);overflow:hidden}\n        #permBuilderRoot .pm-gh{display:flex;align-items:center;gap:9px;padding:10px 12px;border-bottom:1px solid var(--k-line)}\n        #permBuilderRoot .pm-gi{width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;flex:none;background:color-mix(in srgb,var(--gc) 15%,transparent);color:var(--gc)}\n        #permBuilderRoot .pm-gi .material-icons{font-size:17px}\n        #permBuilderRoot .pm-gn{flex:1;min-width:0;font-size:13px;font-weight:900;color:var(--k-tx-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n        #permBuilderRoot .pm-cnt{font-size:10.5px;font-weight:900;padding:1px 8px;border-radius:999px;background:var(--k-btn);border:1px solid var(--k-line2);color:var(--k-mute);font-variant-numeric:tabular-nums}\n        #permBuilderRoot .pm-cnt.some{color:var(--k-gold-tx);border-color:rgba(232,193,90,.45);background:rgba(232,193,90,.1)}\n        #permBuilderRoot .pm-cnt.full{color:var(--k-green-tx);border-color:var(--k-green-line);background:var(--k-green-bg)}\n        #permBuilderRoot .pm-gb{padding:6px}\n        #permBuilderRoot .perm-row{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:9px;cursor:pointer;transition:background .12s}\n        #permBuilderRoot .perm-row:hover{background:var(--k-btn-h)}\n        #permBuilderRoot .perm-row-name{flex:1;line-height:1.35;font-size:12.5px;color:var(--k-tx2)}\n        #permBuilderRoot .perm-row-main{background:var(--k-panel2);margin-bottom:2px}\n        #permBuilderRoot .perm-row-main .perm-row-name{font-weight:800;color:var(--k-tx-strong)}\n        #permBuilderRoot .perm-row-sub{margin-left:12px;padding-left:12px;border-left:2px solid var(--k-line);border-radius:0 9px 9px 0}\n        \n        #permBuilderRoot .perm-group-card:has(.perm-row-main .perm-sw-input:not(:checked)) .perm-row-sub{opacity:.5}\n        #permBuilderRoot .perm-sw-input{display:none}\n        #permBuilderRoot .perm-sw{width:36px;height:20px;border-radius:99px;background:var(--k-line2);position:relative;flex-shrink:0;transition:background .18s}\n        #permBuilderRoot .perm-sw::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:left .18s}\n        #permBuilderRoot .perm-sw-input:checked + .perm-sw{background:#16a34a}\n        #permBuilderRoot .perm-sw-input:checked + .perm-sw::after{left:18px}\n        #permBuilderRoot .pm-gf{display:flex;gap:4px;padding:6px 10px 10px}\n        #permBuilderRoot .pm-link{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 9px;border-radius:7px;font-size:11px;font-weight:800;color:var(--k-mute);background:transparent;border:1px solid var(--k-line);cursor:pointer}\n        #permBuilderRoot .pm-link .material-icons{font-size:14px}\n        #permBuilderRoot .pm-link:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}\n        #permBuilderRoot .pm-link.on:hover{color:var(--k-green-tx);border-color:var(--k-green-line)}\n        \n        #permBuilderRoot .perm-savebar{position:sticky;bottom:10px;z-index:40;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:6px;padding:10px 12px 10px 16px;border-radius:14px;background:color-mix(in srgb,var(--k-panel) 92%,transparent);backdrop-filter:blur(8px);border:1px solid var(--k-line2);box-shadow:var(--k-shadow)}\n        #permBuilderRoot .pm-sv-l{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--k-mute)}\n        #permBuilderRoot .pm-sv-l b{color:var(--k-tx-strong)}\n        #permBuilderRoot #permDirtyHint{align-items:center;gap:5px;font-weight:800;color:var(--k-amber-tx)}\n        #permBuilderRoot #permSaveBtn{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 20px;border-radius:11px;border:1px solid var(--k-gold);background:var(--k-gold);color:var(--k-gold-ink);font-size:13.5px;font-weight:900;cursor:pointer;transition:box-shadow .2s,transform .08s}\n        #permBuilderRoot #permSaveBtn:active{transform:scale(.97)}\n        #permBuilderRoot #permSaveBtn.dirty{box-shadow:0 0 0 3px rgba(232,193,90,.25),0 0 18px rgba(232,193,90,.35)}\n        #permBuilderRoot .pm-gh{cursor:pointer;user-select:none}
        #permBuilderRoot .pm-chev{font-size:18px;color:var(--k-mute);transition:transform .18s}
        #permBuilderRoot .perm-group-card.pm-col .pm-chev{transform:rotate(-90deg)}
        #permBuilderRoot .perm-group-card.pm-col .pm-gb,#permBuilderRoot .perm-group-card.pm-col .pm-gf{display:none}
        #permBuilderRoot .perm-group-card.pm-col .pm-gh{border-bottom:0}
        #permBuilderRoot .pm-mx{margin:6px 2px 2px;border:1px solid var(--k-line);border-radius:11px;overflow:hidden}
        #permBuilderRoot .pm-mx-h,#permBuilderRoot .pm-mx-r{display:grid;grid-template-columns:minmax(0,1fr) 64px 64px;align-items:center}
        #permBuilderRoot .pm-mx-h{background:var(--k-panel2);font-size:10.5px;font-weight:900;color:var(--k-mute);padding:7px 10px}
        #permBuilderRoot .pm-mx-h span:not(:first-child){text-align:center}
        #permBuilderRoot .pm-mx-r{padding:5px 10px;border-top:1px solid var(--k-line)}
        #permBuilderRoot .pm-mx-r:hover{background:var(--k-btn-h)}
        #permBuilderRoot .pm-mx-n{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:800;color:var(--k-tx-strong);min-width:0}
        #permBuilderRoot .pm-mx-n i{width:8px;height:8px;border-radius:50%;flex:none}
        #permBuilderRoot .pm-cell{display:flex;justify-content:center;cursor:pointer}
        #permBuilderRoot .pm-mx-f{display:flex;flex-wrap:wrap;gap:4px;padding:7px 8px;border-top:1px solid var(--k-line);background:var(--k-panel2)}
        #permBuilderRoot .pm-tools{display:flex;gap:4px}
        @media (max-width:1100px){ #permBuilderRoot .pm-wrap{grid-template-columns:1fr} #permBuilderRoot .pm-side{position:static;flex-direction:row;flex-wrap:wrap} #permBuilderRoot .pm-side-h{width:100%} #permBuilderRoot .pm-add{width:100%} #permBuilderRoot #permGroupsGrid{column-count:1} }\n    </style>\n\n    <style>#permBuilderRoot .pm-ddel{flex:none;width:26px;height:26px;display:grid;place-items:center;border:0;border-radius:7px;background:rgba(27,20,6,.12);color:inherit;cursor:pointer;padding:0}#permBuilderRoot .pm-ddel:hover{background:#dc2626;color:#fff}#permBuilderRoot .pm-ddel .material-icons{font-size:17px}#permBuilderRoot .pm-dadd{display:flex;align-items:center;justify-content:center;gap:4px;height:38px;margin-top:4px;border:1px dashed var(--k-line2);border-radius:10px;background:transparent;color:var(--k-tx2);font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}#permBuilderRoot .pm-dadd:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}#permBuilderRoot .pm-dadd .material-icons{font-size:17px}</style>\n    <div class="pm-wrap">\n        <aside class="pm-side">\n            <div class="pm-side-h">① เลือกแผนก <span style="font-weight:600">(ตัวเลข = สิทธิ์ที่เปิด)</span></div>\n            ${deptList}\n            <button type="button" class="pm-dadd" onclick="permDeptAdd()"><span class="material-icons">add</span>เพิ่มแผนก</button>\n        </aside>\n\n        <div style="min-width:0">\n            <div class="pm-top">\n                <div class="pm-now">\n                    <b>② สิทธิ์ของแผนก <span>${permUI.dept}</span></b>\n                    <div class="pm-meter"><i><em id="permTotalBar" style="width:${pct}%"></em></i> เปิดอยู่ <b id="permTotalCnt" style="color:var(--k-tx-strong)">${permUI.draft.length}</b> / ${allItems} รายการ</div>\n                </div>\n                <div class="pm-search"><span class="material-icons">search</span><input type="text" class="pm-in" placeholder="ค้นหาเมนู เช่น วันหยุด, Discord" oninput="permFilter(this.value)"></div>\n                <select id="permCopySelect" class="pm-in" onchange="permCopyFrom(this.value)" title="เอาสิทธิ์ของแผนกอื่นมาเป็นฐาน แล้วค่อยปรับ">${copyOpts}</select>\n                <div class="pm-tools"><button type="button" class="pm-link" onclick="permCollapseAll(true)"><span class="material-icons">unfold_less</span>ย่อทั้งหมด</button><button type="button" class="pm-link" onclick="permCollapseAll(false)"><span class="material-icons">unfold_more</span>ขยายทั้งหมด</button></div>\n            </div>\n\n            <div id="permGroupsGrid"></div>\n\n            <div class="perm-savebar">\n                <div class="pm-sv-l">\n                    <span id="permDirtyHint" style="display:none;"><span class="material-icons" style="font-size:16px">edit_note</span> ยังไม่ได้บันทึก</span>\n                    <span>③ มีผลกับ <b>ทุกคนในแผนก ${permUI.dept}</b></span>\n                </div>\n                <button id="permSaveBtn" onclick="saveMenuPerms()"><span class="material-icons" style="font-size:18px">save</span> บันทึกสิทธิ์</button>\n            </div>\n        </div>\n    </div>`;
  _permRenderGroups();
};

window.saveMenuPerms = async function() {
  if (!window.sysRequireAdmin()) return;
  _permReadMenuPerms();
  const key = permUI.dept;
  Swal.fire({
    title: 'กำลังบันทึกสิทธิ์...',
    didOpen: () => Swal.showLoading()
  });
  let latest = {};
  try {
    const {data: cur, error: curErr} = await appDB.from('settings').select('value').eq('key', 'dept_menu_rules').maybeSingle();
    if (curErr) throw curErr;
    latest = cur && cur.value ? JSON.parse(cur.value) : {};
  } catch (e) {
    return Swal.fire('บันทึกไม่สำเร็จ', 'โหลดสิทธิ์ล่าสุดไม่ได้: ' + (e.message || e), 'error');
  }
  latest[key] = [ ...permUI.draft ];
  const {error: saveErr} = await appDB.from('settings').upsert([ {
    key: 'dept_menu_rules',
    value: JSON.stringify(latest)
  } ]);
  if (saveErr) return Swal.fire('บันทึกไม่สำเร็จ', saveErr.message, 'error');
  MENU_PERMS = latest;
  SETTINGS['dept_menu_rules'] = JSON.stringify(MENU_PERMS);
  window.safeSetItem('cached_menu_rules', JSON.stringify(MENU_PERMS));
  window.permUI.dirty = false;
  Swal.fire({
    icon: 'success',
    title: 'บันทึกสำเร็จ',
    text: `อัปเดตสิทธิ์ของแผนก ${permUI.dept} เรียบร้อย`,
    timer: 1500,
    showConfirmButton: false
  });
  renderPermsTable();
};

// รหัสสิทธิ์ "เข้าหน้า" ของแต่ละหน้า (ชื่อหน้า = รหัสสิทธิ์) — ใช้กันเข้าหน้าผ่านลิงก์ #ชื่อหน้า ทั้งที่ปิดสิทธิ์
window.pageNeedsPerm = function(pageName) {
  if (!pageName || pageName === 'dashboard' || pageName === 'login') return false;
  return PERM_GROUPS.some((g => g.items.some((it => !it.isSub && it.id === pageName))));
};
window.hasUserPerm = function(menuId) {
  if (!window.currentUser || !window.currentUser.id) return false;
  let perms = {};
  try {
    perms = typeof SETTINGS['dept_menu_rules'] === 'string' ? JSON.parse(SETTINGS['dept_menu_rules']) : SETTINGS['dept_menu_rules'] || {};
  } catch (e) {}
  let uDept = window.normDept(window.currentUser.department);
  if (uDept === 'SPECIAL') uDept = window.defaultDeptId();
  let set = perms[uDept];
  if (!Array.isArray(set)) set = perms[window.deptFamily(uDept)] || perms[window.defaultDeptId()] || [];
  return set.includes(menuId);
};

window.applySidebarPermissions = async function() {
  let user = window.currentUser;
  if (!user || !user.id) {
    const savedUser = sessionStorage.getItem('user_platinum_plus');
    if (savedUser) {
      user = JSON.parse(savedUser);
      window.currentUser = user;
    } else return;
  }
  const executeMenuUpdate = () => {
    const allMenuBtns = document.querySelectorAll('#menu-list button');
    const logsBtn = document.querySelector('button[onclick="openLogsPage()"]');
    allMenuBtns.forEach((btn => {
      const onClickAttr = btn.getAttribute('onclick') || '';
      let shouldShow = false;
      if (onClickAttr.includes("showPage('dashboard')")) {
        shouldShow = true;
      } else {
        PERM_GROUPS.forEach((group => {
          group.items.forEach((item => {
            if (item.isSub) return;
            if (onClickAttr.includes(`showPage('${item.id}')`) || onClickAttr.includes(`showPage("${item.id}")`)) {
              if (window.hasUserPerm(item.id)) shouldShow = true;
            }
          }));
        }));
        if (onClickAttr.includes("openAdminPanel()")) {
          if (window.hasUserPerm('admin')) shouldShow = true;
        }
        if (btn.dataset.needAdmin && !window.hasUserPerm('admin')) shouldShow = false;
      }
      if (shouldShow) {
        btn.classList.remove('hidden');
        btn.style.removeProperty('display');
      } else {
        btn.classList.add('hidden');
        btn.style.setProperty('display', 'none', 'important');
      }
    }));
    if (logsBtn) {
      const canSeeLogs = window.hasUserPerm('admin_logs');
      if (canSeeLogs) {
        logsBtn.classList.remove('hidden');
        logsBtn.style.removeProperty('display');
      } else {
        logsBtn.classList.add('hidden');
        logsBtn.style.setProperty('display', 'none', 'important');
      }
    }
    document.querySelectorAll('#menu-list .menu-section-header').forEach((h => {
      let el = h.nextElementSibling;
      let hasVisible = false;
      while (el && !el.classList.contains('menu-section-header')) {
        if (el.tagName === 'BUTTON' && !el.classList.contains('hidden') && el.style.display !== 'none') {
          hasVisible = true;
          break;
        }
        el = el.nextElementSibling;
      }
      h.style.display = hasVisible ? 'flex' : 'none';
    }));
  };
  const cachedRules = localStorage.getItem('cached_menu_rules');
  if (cachedRules && !SETTINGS['dept_menu_rules']) {
    SETTINGS['dept_menu_rules'] = cachedRules;
  }
  executeMenuUpdate();
  if (typeof appDB !== 'undefined') {
    appDB.from('settings').select('value').eq('key', 'dept_menu_rules').single().then((({data: data}) => {
      if (data && data.value && data.value !== cachedRules) {
        SETTINGS['dept_menu_rules'] = data.value;
        window.safeSetItem('cached_menu_rules', data.value);
        executeMenuUpdate();
      }
    })).catch((e => console.log(e)));
  }
};

const sidebarObserver = new MutationObserver((mutations => {
  const menuList = document.getElementById('menu-list');
  if (menuList && menuList.children.length > 0) {
    applySidebarPermissions();
    sidebarObserver.disconnect();
  }
}));

if (document.body) {
  sidebarObserver.observe(document.body, {
    childList: true,
    subtree: true
  });
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
  applySidebarPermissions();
} else {
  document.addEventListener('DOMContentLoaded', applySidebarPermissions);
}

window.SHIFT_GROUPS_ALL = {
  AM: {},
  OD: {}
};

// แผนกของผู้ใช้สำหรับรอบเวลาพัก: ไม่มีแผนก → '' (หน้าลงพักจะแจ้งให้ติดต่อผู้ดูแล) · มีแผนกแต่ยังไม่เคยตั้งชุดเอง → ใช้ชุดเดิม (AM / OD*)
window._slotsViewerDept = function() {
  let d = String(window.currentUser && window.currentUser.department || '').trim().toUpperCase();
  if (!d) return '';
  d = window.normDept(d);
  const all = window.SHIFT_GROUPS_ALL || {};
  if (Object.prototype.hasOwnProperty.call(all, d)) return d;
  return window.deptFamily(d);
};

window.sortSlotsByShift = function(shift, arr) {
  const suf = String(shift || '').replace('กะ', '');
  const defOpen = {
    'เช้า': '08:00',
    'กลาง': '11:00',
    'ดึก': '20:00'
  }[suf] || '00:00';
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  const toMin = s => {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(s || ''));
    return m ? +m[1] * 60 + +m[2] : 9999;
  };
  const open = toMin(S[`open_time_${suf}`] || defOpen);
  const key = sl => (toMin(sl) - open + 1440) % 1440;
  return [ ...arr ].sort(((a, b) => key(a) - key(b)));
};

function _flattenShiftSlots(deptObj) {
  const out = {};
  for (const [shift, val] of Object.entries(deptObj || {})) {
    let arr = [];
    if (Array.isArray(val)) arr = val; else if (val && typeof val === 'object') Object.values(val).forEach((a => {
      if (Array.isArray(a)) arr = arr.concat(a);
    }));
    arr = window.sortSlotsByShift(shift, [ ...new Set(arr) ]);
    if (arr.length) out[shift] = arr;
  }
  return out;
}

window.applyCustomTimeSlots = function() {
  try {
    let rawData = SETTINGS['custom_time_slots'] || SETTINGS['shift_time_slots'] || SETTINGS['manual_time_slots'];
    const defaultTimeSlots = {};
    let parsed = rawData ? typeof rawData === 'string' ? JSON.parse(rawData) : rawData : null;
    if (!parsed) parsed = defaultTimeSlots;
    const SHIFT_KEYS = window.getShiftIds ? window.getShiftIds() : [ 'กะเช้า', 'กะกลาง', 'กะดึก' ];
    const isDeptMap = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).some((k => !SHIFT_KEYS.includes(k)));
    if (isDeptMap) {
      window.SHIFT_GROUPS_ALL = {};
      Object.keys(parsed).forEach((d => { window.SHIFT_GROUPS_ALL[d] = _flattenShiftSlots(parsed[d] || {}); }));
      window.SHIFT_GROUPS_ALL.AM = window.SHIFT_GROUPS_ALL.AM || {};
      window.SHIFT_GROUPS_ALL.OD = window.SHIFT_GROUPS_ALL.OD || {};
    } else {
      const flat = _flattenShiftSlots(parsed);
      window.SHIFT_GROUPS_ALL = {
        AM: flat,
        OD: JSON.parse(JSON.stringify(flat))
      };
    }
    for (const dep of window.getDeptIds('ops')) window.SHIFT_GROUPS_ALL[dep] = window.SHIFT_GROUPS_ALL[dep] || {};
    const vd = window._slotsViewerDept();
    SHIFT_GROUPS = vd ? window.SHIFT_GROUPS_ALL[vd] || {} : {};
  } catch (e) {
    console.error('Error applying custom time slots:', e);
  }
};

// ---------------------------------------------------------------- กฎรอบเวลาพัก (settings.break_slot_rules)
window.BSR_DEFAULT = {
  // ก. การสร้างรอบ
  noOverlap: true, inHours: false, midnight: true, fixedLen: false, fixedLenMin: 30, halfHour: false,
  forbid: false, forbidRanges: [], maxPerShift: false, maxPerShiftN: 20, minGap: false, minGapMin: 0, contiguous: false,
  autoTickAll: true, dropUnused: false,
  // ข. แผนกกับรอบ
  lockByHours: false, deptMin: false, deptMinN: 1, newDeptFrom: '',
  // ค. การจองของพนักงาน (dailyLimit/gap ใช้ SETTINGS เดิม)
  advance: false, advanceDays: 1, cutoff: false, cutoffMin: 15, cancelCutoff: false, cancelCutoffMin: 30,
  firstBook: false, firstBookMin: 30,
  // ง. ความปลอดภัย
  confirmSave: false, protectBooked: true
};

window.getBreakSlotRules = function() {
  let r = {};
  try { r = JSON.parse((typeof SETTINGS !== 'undefined' && SETTINGS.break_slot_rules) || '{}') || {}; } catch (e) { r = {}; }
  const out = Object.assign({}, window.BSR_DEFAULT, r);
  // กฎที่ตัดออกจากกล่องแล้ว — บังคับค่า
  out.midnight = true; out.halfHour = false; out.minGap = false; out.contiguous = false; out.forbid = false; out.lockByHours = false; out.deptMin = false; out.newDeptFrom = '';
  return out;
};

window._bsrMin = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; };
window._bsrRange = slot => { const [a, b] = String(slot || '').split('-'); let s = window._bsrMin(a), e = window._bsrMin(b); if (s === null || e === null) return null; if (e <= s) e += 1440; return { s: s, e: e }; };
window._bsrShiftHours = shift => {
  const suf = String(shift || '').replace('กะ', '');
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  const open = window._bsrMin(S[`open_time_${suf}`]); const close = window._bsrMin(S[`close_time_${suf}`]);
  if (open === null || close === null) return null;
  return { s: open, e: close <= open ? close + 1440 : close };
};
window._bsrOverlap = (a, b) => {
  // เทียบบนวงกลม 24 ชม.: ลอง shift b ±1440
  for (const d of [ -1440, 0, 1440 ]) { const bs = b.s + d, be = b.e + d; if (a.s < be && bs < a.e) return true; }
  return false;
};

// กฎตอนเพิ่มรอบ — คืน { ok, msg }
window.bsrValidateNewSlot = function(shift, slot, existing) {
  const R = window.getBreakSlotRules();
  const [a, b] = String(slot).split('-');
  const s = window._bsrMin(a), e0 = window._bsrMin(b);
  if (s === null || e0 === null) return { ok: false, msg: 'กรุณาระบุเวลาให้ครบ' };
  if (s === e0) return { ok: false, msg: 'เวลาเริ่มกับเวลาจบต้องไม่เท่ากัน' };
  if (e0 < s && !R.midnight) return { ok: false, msg: 'เวลาจบต้องหลังเวลาเริ่ม (กฎ: ไม่อนุญาตข้ามเที่ยงคืน)' };
  const rg = window._bsrRange(slot);
  const len = rg.e - rg.s;
  if (R.fixedLen && len !== R.fixedLenMin) return { ok: false, msg: `ความยาวรอบต้องเท่ากับ ${R.fixedLenMin} นาที (รอบนี้ ${len} นาที)` };
  if (R.halfHour && (s % 30 !== 0 || e0 % 30 !== 0)) return { ok: false, msg: 'นาทีต้องลงท้าย :00 หรือ :30' };
  if (existing.includes(slot)) return { ok: false, msg: `มีรอบ ${slot} อยู่แล้ว` };
  if (R.noOverlap) { const hit = existing.find((x => { const o = window._bsrRange(x); return o && window._bsrOverlap(rg, o); })); if (hit) return { ok: false, msg: `ทับซ้อนกับรอบ ${hit}` }; }
  if (R.minGap && R.minGapMin > 0) {
    const hit = existing.find((x => { const o = window._bsrRange(x); if (!o) return false; for (const d of [ -1440, 0, 1440 ]) { const gap = Math.min(Math.abs(rg.s - (o.e + d)), Math.abs((o.s + d) - rg.e)); if (gap < R.minGapMin && !window._bsrOverlap(rg, { s: o.s + d, e: o.e + d })) return true; } return false; }));
    if (hit) return { ok: false, msg: `ต้องห่างจากรอบ ${hit} อย่างน้อย ${R.minGapMin} นาที` };
  }
  if (R.inHours) {
    const H = window._bsrShiftHours(shift);
    if (H) { const inside = [ -1440, 0, 1440 ].some((d => rg.s + d >= H.s && rg.e + d <= H.e)); if (!inside) return { ok: false, msg: `ต้องอยู่ในเวลาทำการของ${shift} (${String(SETTINGS[`open_time_${String(shift).replace('กะ', '')}`])}–${String(SETTINGS[`close_time_${String(shift).replace('กะ', '')}`])})` }; }
  }
  if (R.forbid && Array.isArray(R.forbidRanges)) {
    const hit = R.forbidRanges.find((x => { const o = window._bsrRange(x); return o && window._bsrOverlap(rg, o); }));
    if (hit) return { ok: false, msg: `อยู่ในช่วงต้องห้าม ${hit}` };
  }
  if (R.maxPerShift && existing.length >= R.maxPerShiftN) return { ok: false, msg: `${shift} มีได้ไม่เกิน ${R.maxPerShiftN} รอบ` };
  return { ok: true };
};

// กฎตอนบันทึกตาราง — คืน { ok, msg, work }
window.bsrValidateSave = function(work, depts) {
  const R = window.getBreakSlotRules();
  const W = JSON.parse(JSON.stringify(work || {}));
  const SH = window.getShiftIds();
  for (const sh of SH) {
    const union = [ ...new Set(depts.flatMap((d => Array.isArray(W[d] && W[d][sh]) ? W[d][sh] : []))) ];
    if (R.contiguous && union.length > 1) {
      const sorted = window.sortSlotsByShift(sh, union);
      for (let i = 1; i < sorted.length; i++) { const p = window._bsrRange(sorted[i - 1]), c = window._bsrRange(sorted[i]); if (p && c && (c.s % 1440) !== (p.e % 1440)) return { ok: false, msg: `${sh}: รอบต้องต่อเนื่องกัน — มีช่องโหว่ระหว่าง ${sorted[i - 1]} กับ ${sorted[i]}` }; }
    }
    if (R.deptMin) { for (const d of depts) { const n = Array.isArray(W[d] && W[d][sh]) ? W[d][sh].length : 0; if (n > 0 && n < R.deptMinN) return { ok: false, msg: `${d} · ${sh}: ต้องมีอย่างน้อย ${R.deptMinN} รอบ (ตอนนี้ ${n})` }; } }
  }
  return { ok: true, work: W };
};

// "ตอนนี้" บนแกนเวลาของวันทำงาน (work_date) ของกะนั้น — กะข้ามคืนหลังเที่ยงคืน work_date คือเมื่อวาน และเวลาปัจจุบันนับต่อจาก 24:00
// คืน null ถ้า work_date ไม่ใช่วันทำงานที่กำลังเดินอยู่ (วันอื่น → ไม่ต้องเช็คเวลา)
window._bsrLiveNowMin = function(workDate, shiftName) {
  const now = new Date;
  const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = fmt(now);
  const y = new Date(now.getTime()); y.setDate(y.getDate() - 1);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (workDate === today) return nowMin;
  const H = window._bsrShiftHours(shiftName);
  const night = H ? H.e > 1440 : (typeof window.shiftIsNight === 'function' && window.shiftIsNight(shiftName));
  if (workDate === fmt(y) && night && (!H || nowMin < H.e - 1440)) return nowMin + 1440;
  return null;
};

// กฎตอนพนักงานจอง — คืน { ok, msg }
window.bsrCheckBooking = function(dateVal, shiftName, slot, myBookings) {
  const R = window.getBreakSlotRules();
  const now = new Date;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const rg = window._bsrRange(slot);
  if (R.advance) {
    const d0 = new Date(today + 'T00:00:00'), d1 = new Date(String(dateVal) + 'T00:00:00');
    const diff = Math.round((d1 - d0) / 86400000);
    if (diff > R.advanceDays) return { ok: false, msg: `จองล่วงหน้าได้ไม่เกิน ${R.advanceDays} วัน` };
  }
  const liveMin = window._bsrLiveNowMin(dateVal, shiftName); // null = ไม่ใช่วันทำงานที่กำลังเดิน
  if (rg && liveMin !== null && R.cutoff) {
    let start = rg.s; if (liveMin > start + 720) start += 1440;
    if (liveMin > start - R.cutoffMin) return { ok: false, msg: `ต้องจองก่อนรอบเริ่มอย่างน้อย ${R.cutoffMin} นาที (รอบ ${slot})` };
  }
  if (R.firstBook && liveMin !== null && !(myBookings || []).some((b => b.shift_name === shiftName))) {
    const H = window._bsrShiftHours(shiftName);
    if (H) {
      const openAt = (H.s + R.firstBookMin) % 1440;
      // liveMin อยู่บนแกนเดียวกับ H (กะข้ามคืนหลังเที่ยงคืนถูกบวก 1440 แล้ว) → ก่อนเข้างาน = ยังจองไม่ได้
      if (liveMin < H.s + R.firstBookMin) return { ok: false, msg: `เริ่มจองครั้งแรกได้ตั้งแต่ ${String(Math.floor(openAt / 60)).padStart(2, '0')}:${String(openAt % 60).padStart(2, '0')} (หลังเข้างาน ${R.firstBookMin} นาที)` };
    }
  }
  return { ok: true };
};

window.bsrCheckCancel = function(item) {
  const R = window.getBreakSlotRules();
  if (!R.cancelCutoff || !item) return { ok: true };
  const liveMin = window._bsrLiveNowMin(item.work_date, item.shift_name);
  if (liveMin === null) return { ok: true };
  const rg = window._bsrRange(item.time_slot);
  if (!rg) return { ok: true };
  let start = rg.s; if (liveMin > start + 720) start += 1440;
  if (liveMin > start - R.cancelCutoffMin) return { ok: false, msg: `ยกเลิกได้ก่อนรอบเริ่มอย่างน้อย ${R.cancelCutoffMin} นาที` };
  return { ok: true };
};

// กล่องตั้งค่ากฎ
window.openTimeSlotRules = async function() {
  if (!window.sysRequireAdmin()) return;
  const R = window.getBreakSlotRules();
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  const D = { R: JSON.parse(JSON.stringify(R)), dailyLimit: Math.max(1, parseInt(S.daily_limit || 2) || 2), gapMin: typeof window.getBreakGapMin === 'function' ? window.getBreakGapMin() : 0 };
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const row = (key, title, desc, numKey, unit, min, max) => `<div class="bsr-row"><div class="t"><b>${title}</b><span>${desc}</span></div>${numKey ? `<span class="num" data-num="${numKey}"><button type="button" data-d="-1">−</button><b>${esc(D.R[numKey] !== undefined ? D.R[numKey] : D[numKey])}</b><small>${unit}</small><button type="button" data-d="1">+</button></span>` : ''}${key ? `<label class="sw"><input type="checkbox" data-key="${key}" ${D.R[key] ? 'checked' : ''}><i></i></label>` : ''}</div>`;
  const forbidRow = () => `<div class="bsr-row"><div class="t"><b>ห้ามเพิ่มในช่วงต้องห้าม</b><span>เช่น ช่วงพีค — ช่วง: <span id="bsrForbidList">${(D.R.forbidRanges || []).map((x => `<code>${esc(x)}</code>`)).join(' ') || 'ยังไม่มี'}</span></span><div class="fb"><input type="time" id="bsrFbA"><span>–</span><input type="time" id="bsrFbB"><button type="button" class="mini" id="bsrFbAdd">เพิ่มช่วง</button><button type="button" class="mini" id="bsrFbClr">ล้าง</button></div></div><label class="sw"><input type="checkbox" data-key="forbid" ${D.R.forbid ? 'checked' : ''}><i></i></label></div>`;
  const panes = {
    create: `${row('noOverlap', 'ห้ามรอบทับซ้อนกัน', 'เพิ่ม 09:15-09:45 ไม่ได้ถ้ามี 09:00-09:30 อยู่แล้ว (ต่อกันพอดีได้)')}
      ${row('inHours', 'ต้องอยู่ในเวลาทำการของกะ', 'นอกเวลาเข้า-เลิกงานของกะนั้น เพิ่มไม่ได้')}
      ${row('fixedLen', 'ความยาวรอบคงที่', 'รอบใหม่ต้องยาวเท่านี้ (รอบเดิมไม่กระทบ)', 'fixedLenMin', 'นาที', 5, 240)}
      ${row('maxPerShift', 'จำกัดจำนวนรอบต่อกะ', 'เพิ่มเกินนี้ไม่ได้', 'maxPerShiftN', 'รอบ', 1, 60)}
      ${row('autoTickAll', 'รอบใหม่ติ๊กให้ทุกแผนกอัตโนมัติ', 'ปิด = เพิ่มแล้วยังไม่ติ๊กใคร ไปติ๊กเอง')}
      ${row('dropUnused', 'ลบรอบที่ไม่มีแผนกใช้ตอนบันทึก', 'ปิด = ถามก่อนทุกครั้ง')}`,
    book: `${row('firstBook', 'เริ่มจองครั้งแรกได้หลังเข้างาน', 'ยังไม่มีรายการพักของกะนั้น จะจองได้เมื่อเลยเวลาเข้างานแล้ว — จองแล้วยกเลิก/เลือกใหม่ได้ตลอด', 'firstBookMin', 'นาที', 0, 240)}
      ${row('advance', 'จองล่วงหน้าได้', 'ไม่เกิน', 'advanceDays', 'วัน', 0, 30)}
      ${row('cutoff', 'ปิดจองก่อนรอบเริ่ม', 'ต้องจองก่อนรอบเริ่มอย่างน้อย', 'cutoffMin', 'นาที', 0, 240)}
      ${row('cancelCutoff', 'ยกเลิกได้ถึงเมื่อไหร่', 'ยกเลิกได้ก่อนรอบเริ่มอย่างน้อย', 'cancelCutoffMin', 'นาที', 0, 240)}
      <div class="bsr-row"><div class="t"><b>จองได้กี่รอบต่อวัน</b><span>โควตาต่อคนต่อวัน (บังคับเสมอ)</span></div><span class="num" data-num="dailyLimit"><button type="button" data-d="-1">−</button><b>${D.dailyLimit}</b><small>รอบ</small><button type="button" data-d="1">+</button></span></div>
      <div class="bsr-row"><div class="t"><b>รอบที่จองต้องห่างกัน</b><span>2 รอบของคนเดียวกันต้องห่างอย่างน้อยเท่านี้ · 0 = ห้ามแค่รอบที่ติดกัน (บังคับเสมอ)</span></div><span class="num" data-num="gapMin"><button type="button" data-d="-1">−</button><b>${D.gapMin}</b><small>นาที</small><button type="button" data-d="1">+</button></span></div>`,
    safe: `${row('confirmSave', 'บันทึกต้องยืนยัน', 'ก่อนบันทึกตารางรอบ ถามยืนยันพร้อมสรุปการเปลี่ยนแปลง')}
      ${row('protectBooked', 'ห้ามลบรอบที่มีคนจองอยู่วันนี้', 'ปิด = ลบได้ การจองเดิมยังอยู่')}`
  };
  const html = `<div class="bsr">
    <div class="nav">
      <button type="button" class="on" data-p="create"><span class="material-icons">add_box</span>การสร้างรอบ</button>
      <button type="button" data-p="book"><span class="material-icons">event_available</span>การจองของพนักงาน</button>
      <button type="button" data-p="safe"><span class="material-icons">shield</span>ความปลอดภัย</button>
    </div>
    <div class="main">
      ${Object.keys(panes).map((k => `<div class="pane${k === 'create' ? ' on' : ''}" data-p="${k}">${panes[k]}</div>`)).join('')}
    </div>
  </div>`;
  const r = await Swal.fire({
    title: '<div style="font-size:15px;font-weight:900;display:flex;align-items:center;gap:8px"><span class="material-icons" style="font-size:18px;color:#818cf8">tune</span>ตั้งค่ากฎรอบเวลาพัก</div>',
    html: html, width: Math.min(900, window.innerWidth - 24), background: '#0b1120',
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ปิด', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
    customClass: { popup: 'rounded-3xl border border-slate-700 rs-big' },
    didOpen: (el) => {
      const hc = el.querySelector('.swal2-html-container'); hc.style.padding = '0'; hc.style.margin = '8px 0 0';
      el.addEventListener('click', (ev => {
        const nav = ev.target.closest('.bsr .nav button');
        if (nav) { el.querySelectorAll('.bsr .nav button').forEach((b => b.classList.toggle('on', b === nav))); el.querySelectorAll('.bsr .pane').forEach((p => p.classList.toggle('on', p.dataset.p === nav.dataset.p))); return; }
        const nb = ev.target.closest('.num button');
        if (nb) { const box = nb.closest('.num'); const k = box.dataset.num; const b = box.querySelector('b'); const lim = { fixedLenMin: [ 5, 240 ], minGapMin: [ 0, 120 ], maxPerShiftN: [ 1, 60 ], deptMinN: [ 1, 30 ], advanceDays: [ 0, 30 ], cutoffMin: [ 0, 240 ], cancelCutoffMin: [ 0, 240 ], firstBookMin: [ 0, 240 ], dailyLimit: [ 1, 10 ], gapMin: [ 0, 240 ] }[k] || [ 0, 999 ]; const step = /Min$|gapMin/.test(k) && k !== 'fixedLenMin' ? 5 : k === 'fixedLenMin' ? 5 : 1; let v = (parseInt(b.textContent) || 0) + (+nb.dataset.d) * step; v = Math.max(lim[0], Math.min(lim[1], v)); b.textContent = v; if (k in D.R) D.R[k] = v; else D[k] = v; return; }
        const sg = ev.target.closest('.seg button');
        if (sg) { D.R.newDeptFrom = sg.dataset.from; sg.parentElement.querySelectorAll('button').forEach((b => b.classList.toggle('on', b === sg))); return; }
        if (ev.target.closest('#bsrFbAdd')) { const a = el.querySelector('#bsrFbA').value, b = el.querySelector('#bsrFbB').value; if (!a || !b || a === b) return; D.R.forbidRanges = [ ...new Set([ ...(D.R.forbidRanges || []), `${a}-${b}` ]) ]; el.querySelector('#bsrForbidList').innerHTML = D.R.forbidRanges.map((x => `<code>${esc(x)}</code>`)).join(' '); return; }
        if (ev.target.closest('#bsrFbClr')) { D.R.forbidRanges = []; el.querySelector('#bsrForbidList').innerHTML = 'ยังไม่มี'; return; }
      }));
      el.addEventListener('change', (ev => { if (ev.target.matches('input[data-key]')) D.R[ev.target.dataset.key] = !!ev.target.checked; }));
    },
    preConfirm: () => true
  });
  if (!r.isConfirmed) return;
  Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  const ups = [ { key: 'break_slot_rules', value: JSON.stringify(D.R) }, { key: 'daily_limit', value: String(D.dailyLimit) }, { key: 'break_gap_min', value: String(D.gapMin) } ];
  const { error } = await appDB.from('settings').upsert(ups);
  if (error) return Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
  SETTINGS.break_slot_rules = JSON.stringify(D.R); SETTINGS.daily_limit = D.dailyLimit; SETTINGS.break_gap_min = String(D.gapMin);
  if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
  try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่ารอบเวลาพัก', performed_by: window.currentUser?.username || 'admin', target_details: 'อัปเดตกฎรอบเวลาพัก' } ]); } catch (e) {}
  if (typeof window.renderManualTimeSlots === 'function') window.renderManualTimeSlots();
  if (typeof window.refreshTimeSlots === 'function') window.refreshTimeSlots();
  Swal.fire({ icon: 'success', title: 'บันทึกกฎแล้ว', timer: 1100, showConfirmButton: false });
};

// ---------------------------------------------------------------- รอบเวลาพัก: ตารางรอบ × แผนก (ติ๊กว่าแผนกไหนใช้รอบไหน)
window._ts = window._ts || { shift: '', work: null, dirty: 0 };

window._tsDepts = function() {
  const sys = typeof window.getSystemDepts === 'function' ? window.getSystemDepts() : [];
  const have = Object.keys(window.SHIFT_GROUPS_ALL || {});
  const all = [ ...new Set([ ...sys, ...have ]) ];
  return all.filter((d => d && typeof d === 'string'));
};

window._tsWork = function() {
  const T = window._ts;
  if (!T.work) {
    T.work = JSON.parse(JSON.stringify(window.SHIFT_GROUPS_ALL || {}));
    // แผนกที่ยังไม่มีชุดของตัวเอง = ใช้ชุดของ AM (หรือ OD ถ้าชื่อขึ้นต้น OD) อยู่ → แสดงตามที่ใช้จริง
    window._tsDepts().forEach((d => {
      if (T.work[d] && Object.keys(T.work[d]).length) return;
      const R = window.getBreakSlotRules();
      const fb = R.newDeptFrom === '' ? '' : (window.isDeptId(R.newDeptFrom) ? R.newDeptFrom : window.deptFamily(d));
      T.work[d] = fb ? JSON.parse(JSON.stringify(T.work[fb] || {})) : {};
    }));
    T.dirty = 0;
  }
  return T.work;
};

window.tsPickShift = function(sh) { window._ts.shift = sh; window.renderManualTimeSlots(); };

window.tsToggle = function(dept, slot, on) {
  const W = window._tsWork();
  const sh = window._ts.shift;
  if (on && window.getBreakSlotRules().lockByHours) {
    const H = window._bsrShiftHours(sh), rg = window._bsrRange(slot);
    if (H && rg && ![ -1440, 0, 1440 ].some((d => rg.s + d >= H.s && rg.e + d <= H.e))) { Swal.fire('ติ๊กไม่ได้', `รอบ ${slot} อยู่นอกเวลาทำการของ${sh} (กฎ: ติ๊กได้เฉพาะรอบในเวลาทำการ)`, 'warning'); window.renderManualTimeSlots(); return; }
  }
  W[dept] = W[dept] || {};
  const arr = Array.isArray(W[dept][sh]) ? W[dept][sh] : [];
  const has = arr.includes(slot);
  if (on && !has) arr.push(slot);
  if (!on && has) arr.splice(arr.indexOf(slot), 1);
  W[dept][sh] = window.sortSlotsByShift(sh, arr);
  window._ts.dirty++;
  window.renderManualTimeSlots();
};

window.tsToggleAll = function(slot, on) {
  const W = window._tsWork();
  const sh = window._ts.shift;
  window._tsDepts().forEach((dept => {
    W[dept] = W[dept] || {};
    const arr = Array.isArray(W[dept][sh]) ? W[dept][sh] : [];
    const has = arr.includes(slot);
    if (on && !has) arr.push(slot);
    if (!on && has) arr.splice(arr.indexOf(slot), 1);
    W[dept][sh] = window.sortSlotsByShift(sh, arr);
  }));
  window._ts.dirty++;
  window.renderManualTimeSlots();
};

window.addManualTimeSlot = function() {
  if (!window.sysRequireAdmin()) return;
  const start = (document.getElementById('newTimeStart') || {}).value;
  const end = (document.getElementById('newTimeEnd') || {}).value;
  if (!start || !end) return Swal.fire('เตือน', 'กรุณาระบุเวลาให้ครบ', 'warning');
  if (start === end) return Swal.fire('เตือน', 'เวลาเริ่มกับเวลาจบต้องไม่เท่ากัน', 'warning');
  const slot = `${start}-${end}`;
  const W = window._tsWork();
  const sh = window._ts.shift;
  const existing = [ ...new Set(window._tsDepts().flatMap((d => Array.isArray(W[d] && W[d][sh]) ? W[d][sh] : []))) ];
  const v = window.bsrValidateNewSlot(sh, slot, existing);
  if (!v.ok) return Swal.fire('เพิ่มไม่ได้', v.msg, 'warning');
  window._ts.flash = slot;
  if (window.getBreakSlotRules().autoTickAll) window.tsToggleAll(slot, true);
  else { window._tsDepts().forEach((d => { W[d] = W[d] || {}; })); (window._ts.extra = window._ts.extra || {})[sh] = [ ...new Set([ ...((window._ts.extra || {})[sh] || []), slot ]) ]; window._ts.dirty++; window.renderManualTimeSlots(); }
  const a = document.getElementById('newTimeStart'), b = document.getElementById('newTimeEnd');
  if (a) a.value = ''; if (b) b.value = '';
};

window.deleteManualTimeSlot = async function(slot) {
  if (!window.sysRequireAdmin()) return;
  if (window.getBreakSlotRules().protectBooked) {
    try {
      const t = new Date; const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      const { data } = await appDB.from('schedules').select('staff_name').eq('work_date', today).eq('shift_name', window._ts.shift).eq('time_slot', slot).limit(5);
      if (data && data.length) return Swal.fire('ลบไม่ได้', `รอบ ${slot} มีคนจองอยู่วันนี้ (${data.map((x => x.staff_name)).join(', ')}) — กฎ: ห้ามลบรอบที่มีคนจอง`, 'warning');
    } catch (e) {}
  }
  if (window._ts.extra && window._ts.extra[window._ts.shift]) window._ts.extra[window._ts.shift] = window._ts.extra[window._ts.shift].filter((x => x !== slot));
  window.tsToggleAll(slot, false);
};

window.tsDiscard = function() { window._ts.work = null; window._ts.dirty = 0; window.renderManualTimeSlots(); };

window.saveManualTimeSlots = async function() {
  if (!window.sysRequireAdmin()) return;
  const R = window.getBreakSlotRules();
  const depts = window._tsDepts();
  const vs = window.bsrValidateSave(window._tsWork(), depts);
  if (!vs.ok) return Swal.fire('บันทึกไม่ได้', vs.msg, 'warning');
  if (R.confirmSave) {
    const c = await Swal.fire({ icon: 'question', title: 'ยืนยันบันทึกรอบเวลาพัก?', text: `มีการแก้ไข ${window._ts.dirty} รายการ จะมีผลกับหน้าลงพักของพนักงานทันที`, showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'กลับไปแก้', confirmButtonColor: '#b8901f' });
    if (!c.isConfirmed) return;
  }
  const W = window._tsWork();
  if (!R.dropUnused) {
    const SHs = window.getShiftIds();
    const unused = SHs.flatMap((sh => ((window._ts.extra || {})[sh] || []).filter((sl => !depts.some((d => Array.isArray(W[d] && W[d][sh]) && W[d][sh].includes(sl)))))));
    if (unused.length) { const c = await Swal.fire({ icon: 'warning', title: 'มีรอบที่ไม่มีแผนกใช้', html: `${unused.map((x => `<code>${x}</code>`)).join(' ')}<br><span style="font-size:12px;color:var(--k-mute)">รอบที่ไม่มีแผนกติ๊กจะไม่ถูกเก็บไว้</span>`, showCancelButton: true, confirmButtonText: 'บันทึกต่อ', cancelButtonText: 'กลับไปติ๊ก', confirmButtonColor: '#b8901f' }); if (!c.isConfirmed) return; }
  }
  // ตัดกะ/แผนกที่ว่าง
  const clean = {};
  Object.keys(W).forEach((d => { const o = {}; Object.keys(W[d] || {}).forEach((sh => { if (Array.isArray(W[d][sh]) && W[d][sh].length) o[sh] = W[d][sh]; })); if (Object.keys(o).length) clean[d] = o; }));
  Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  const { error } = await appDB.from('settings').upsert([ { key: 'custom_time_slots', value: JSON.stringify(clean) } ]);
  if (error) return Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
  SETTINGS['custom_time_slots'] = JSON.stringify(clean);
  window.applyCustomTimeSlots();
  if (typeof window.refreshTimeSlots === 'function') window.refreshTimeSlots();
  try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่ารอบเวลาพัก', performed_by: window.currentUser?.username || 'admin', target_details: `อัปเดตรอบเวลาพัก (${Object.keys(clean).join(', ')})` } ]); } catch (e) {}
  window._ts.work = null; window._ts.dirty = 0; window._ts.extra = null;
  window.renderManualTimeSlots();
  Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', timer: 1200, showConfirmButton: false });
};


window.renderManualTimeSlots = function() {
  const container = document.getElementById('manualTimeSlotsContainer');
  if (!container) return;
  const T = window._ts;
  const W = window._tsWork();
  const SH = window.getShiftIds();
  const SH_SHORT = {}; window.getShifts().forEach((sd => { SH_SHORT[sd.id] = sd.short; }));
  if (!SH.includes(T.shift)) T.shift = SH[0] || '';
  const sh = T.shift;
  const depts = window._tsDepts();
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const isAdmin = typeof window.sysIsAdmin === 'function' ? window.sysIsAdmin() : true;
  const extra = (T.extra && T.extra[sh]) || [];
  const slots = window.sortSlotsByShift(sh, [ ...new Set([ ...depts.flatMap((d => Array.isArray(W[d] && W[d][sh]) ? W[d][sh] : [])), ...extra ]) ]);
  const prevWrap = container.querySelector('.ts .wrap');
  const prevScroll = prevWrap ? prevWrap.scrollTop : 0;
  const has = (d, s) => Array.isArray(W[d] && W[d][sh]) && W[d][sh].includes(s);
  const rows = slots.map((s => {
    const n = depts.filter((d => has(d, s))).length;
    return `<tr class="${n === 0 ? 'none' : ''}${T.flash === s ? ' flash' : ''}" data-slot="${esc(s)}">
      <td class="sl"><b>${esc(s)}</b>${n === 0 ? '<small>ไม่มีแผนกใช้</small>' : ''}</td>
      ${depts.map((d => `<td class="c"><label class="ck"><input type="checkbox" ${has(d, s) ? 'checked' : ''} ${isAdmin ? '' : 'disabled'} onchange="tsToggle('${esc(d)}','${esc(s)}',this.checked)"><i></i></label></td>`)).join('')}
      <td class="x">${isAdmin ? `<button type="button" title="ลบรอบนี้ออกจากทุกแผนก" onclick="deleteManualTimeSlot('${esc(s)}')"><span class="material-icons">close</span></button>` : ''}</td>
    </tr>`;
  })).join('');
  container.innerHTML = `
    <style>
      .ts{font-size:12.5px;color:var(--k-tx2)}
      .ts .bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px}
      .ts .bar .sp{flex:1}
      .ts .lb{font-size:11px;color:var(--k-mute);font-weight:800}
      .ts .pill{height:28px;padding:0 12px;border-radius:999px;font-size:12px;font-weight:800;border:1px solid var(--k-line2);color:var(--k-tx3);background:transparent;cursor:pointer}
      .ts .pill.on{background:#E8C15A;color:#1b1406;border-color:#E8C15A}
      .ts .btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-btn);color:var(--k-tx2);font-weight:800;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
      .ts .btn:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}
      .ts .btn .material-icons{font-size:15px}
      .ts .btn.primary{background:#E8C15A;border-color:#E8C15A;color:#1b1406}.ts .btn.primary:disabled{opacity:.45;cursor:not-allowed}
      .ts .btn.ghost{background:transparent}
      .ts input[type=time]{height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:12px;outline:none;width:108px}
      .ts .wrap{border:1px solid var(--k-line);border-radius:12px;overflow:auto;max-height:340px}
      .ts table{width:100%;border-collapse:separate;border-spacing:0}
      .ts th{position:sticky;top:0;z-index:2;font-size:11px;color:var(--k-mute);font-weight:800;text-align:center;padding:7px 6px;background:#0f172a;border-bottom:1px solid var(--k-line);white-space:nowrap}
      html:not(.dark) .ts th{background:#f1f5f9}
      .ts th.sl,.ts td.sl{text-align:left;padding-left:12px;position:sticky;left:0;background:#0b1120;z-index:1}
      .ts th.sl{z-index:3;background:#0f172a}
      html:not(.dark) .ts td.sl{background:#fff}html:not(.dark) .ts th.sl{background:#f1f5f9}
      .ts td{padding:5px 6px;border-bottom:1px solid var(--k-line);text-align:center;vertical-align:middle}
      .ts tr:last-child td{border-bottom:0}
      .ts td.sl b{color:var(--k-tx-strong);font-size:12.5px;font-family:ui-monospace,monospace}
      .ts td.sl small{display:block;font-size:10px;color:var(--k-red-tx);font-weight:800}
      .ts tr.none td.sl b{opacity:.5}
      .ts .ck{display:inline-flex;cursor:pointer}.ts .ck input{display:none}
      .ts .ck i{width:18px;height:18px;border-radius:5px;border:1px solid var(--k-line3);background:var(--k-field);display:inline-flex;align-items:center;justify-content:center}
      .ts .ck input:checked+i{background:#E8C15A;border-color:#E8C15A}
      .ts .ck input:checked+i::after{content:'';width:5px;height:9px;border:solid #1b1406;border-width:0 2px 2px 0;transform:rotate(45deg);margin-top:-2px}
      .ts .ck input:disabled+i{opacity:.5;cursor:not-allowed}
      .ts td.x button{border:0;background:transparent;color:var(--k-mute);cursor:pointer;padding:0}
      .ts td.x button:hover{color:var(--k-red-tx)}.ts td.x .material-icons{font-size:15px}
      .ts .add{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px;padding:8px 10px;border:1px dashed var(--k-line2);border-radius:10px;background:var(--k-sunk)}
      .ts .foot{display:flex;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap;font-size:11.5px;color:var(--k-mute)}
      .ts .foot .sp{flex:1}
      .ts .empty{padding:24px;text-align:center;color:var(--k-mute)}
      .ts tr.flash td{background:rgba(232,193,90,.14)}
      .ts .btn.icon{padding:0 9px}
    </style>
    <div class="ts">
      <div class="bar">
        <span class="lb">กะ</span>
        ${SH.map((s => `<button type="button" class="pill${s === sh ? ' on' : ''}" onclick="tsPickShift('${s}')">${SH_SHORT[s]}</button>`)).join('')}
        <span class="sp"></span>
        <span class="lb">${slots.length} รอบ · ติ๊ก = แผนกนั้นเห็นรอบนี้ในหน้าลงพัก</span>
        ${isAdmin ? `<button type="button" class="btn icon" onclick="openTimeSlotRules()" title="ตั้งค่ากฎรอบเวลาพัก"><span class="material-icons">tune</span>ตั้งค่า</button>` : ''}
      </div>
      <div class="wrap">
        <table>
          <thead><tr><th class="sl">รอบเวลา</th>${depts.map((d => `<th>${esc(d)}</th>`)).join('')}<th style="width:32px"></th></tr></thead>
          <tbody>${rows || `<tr><td colspan="${depts.length + 2}" class="empty">ยังไม่มีรอบเวลาของ${esc(sh)}</td></tr>`}</tbody>
        </table>
      </div>
      ${isAdmin ? `<div class="add">
        <span class="lb">เพิ่มรอบ (${esc(SH_SHORT[sh])})</span>
        <input type="time" id="newTimeStart"><span class="lb">–</span><input type="time" id="newTimeEnd">
        <button type="button" class="btn" onclick="addManualTimeSlot()"><span class="material-icons">add</span>เพิ่ม</button>
        <span class="lb" style="font-weight:700">${window.getBreakSlotRules().autoTickAll ? 'รอบใหม่จะติ๊กให้ทุกแผนกก่อน แล้วค่อยเอาออกได้' : 'รอบใหม่ยังไม่ติ๊กให้ใคร ไปติ๊กเอง'}</span>
      </div>` : ''}
      <div class="foot">
        <span>${T.dirty ? `มีการแก้ไข ${T.dirty} รายการ ยังไม่บันทึก` : 'ค่าที่แสดงคือค่าที่ใช้อยู่'}</span>
        <span class="sp"></span>
        ${isAdmin ? `${T.dirty ? `<button type="button" class="btn ghost" onclick="tsDiscard()">ยกเลิกการแก้</button>` : ''}
        <button type="button" class="btn primary" onclick="saveManualTimeSlots()" ${T.dirty ? '' : 'disabled'}><span class="material-icons">save</span>บันทึก</button>` : ''}
      </div>
    </div>`;
  const wrap = container.querySelector('.ts .wrap');
  if (wrap) {
    wrap.scrollTop = prevScroll;
    if (T.flash) { const tr = wrap.querySelector(`tr[data-slot="${CSS.escape(T.flash)}"]`); if (tr && tr.scrollIntoView) tr.scrollIntoView({ block: 'center' }); setTimeout((() => { T.flash = null; const x = wrap.querySelector('tr.flash'); if (x) x.classList.remove('flash'); }), 1600); }
  }
};
