window.loadDutyAssignmentMap = async function(filteredData, shiftFilterUi) {
  const map = {};
  if (typeof appDB === 'undefined') return map;
  try {
    const dates = [ ...new Set((filteredData || []).map((r => r.date)).filter(Boolean)) ];
    if (dates.length === 0) {
      const dEl = document.getElementById('summaryDateFilter');
      if (dEl && dEl.value) dates.push(dEl.value);
    }
    if (dates.length === 0) return map;
    const deptsToTry = window.getDeptIds().filter((d => window.deptKind(d) !== 'other'));
    const myDept = typeof currentUser !== 'undefined' && currentUser ? currentUser.department || currentUser.dept : '';
    if (myDept && !deptsToTry.includes(myDept)) deptsToTry.unshift(myDept);
    const shiftsToTry = shiftFilterUi && shiftFilterUi !== 'ALL' ? [ shiftFilterUi ] : window.getShiftIds('summary');
    const keys = [];
    dates.forEach((date => {
      deptsToTry.forEach((dept => {
        shiftsToTry.forEach((shift => {
          keys.push(`duty_roster_${dept}_${date}_${shift}`);
        }));
      }));
    }));
    if (keys.length === 0) return map;
    const {data: data, error: error} = await appDB.from('settings').select('key, value').in('key', keys);
    if (error || !data) return map;
    data.forEach((row => {
      if (!row.value) return;
      try {
        const rosterData = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
        Object.keys(rosterData).forEach((primaryTeam => {
          const arr = rosterData[primaryTeam];
          if (!Array.isArray(arr)) return;
          arr.forEach((u => {
            if (!u || !u.username) return;
            if (String(u.username).includes('ขาดคน')) return;
            const key = String(u.username).toLowerCase().trim();
            if (!map[key]) {
              map[key] = {
                main: primaryTeam,
                secondary: u.secondary_team || null
              };
            }
          }));
        }));
      } catch (e) {
        console.warn('parse roster failed:', row.key, e);
      }
    }));
  } catch (e) {
    console.error('loadDutyAssignmentMap error:', e);
  }
  return map;
};

window.exportSummaryToExcel = async function() {
  if (!pendingSummaryData || pendingSummaryData.length === 0) return Swal.fire('ไม่มีข้อมูล', 'ไม่มีข้อมูลสำหรับดาวน์โหลด กรุณาอัปโหลดไฟล์ให้เรียบร้อย', 'warning');
  window.loadExcelLibrary((async function() {
    Swal.fire({
      title: 'กำลังสร้างไฟล์ Excel...',
      text: 'จัดระเบียบตามรูปแบบใหม่...',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });
    try {
      const shiftFilter = document.getElementById('summaryShiftFilter') ? document.getElementById('summaryShiftFilter').value : 'ALL';
      const odFilter = document.getElementById('summaryOdFilter') ? document.getElementById('summaryOdFilter').value : 'ALL';
      let filteredData = pendingSummaryData;
      if (shiftFilter !== 'ALL') filteredData = filteredData.filter((item => smShiftMatch(item, shiftFilter)));
      if (odFilter !== 'ALL') filteredData = filteredData.filter((item => item.odType === odFilter || item.odType === undefined && odFilter === 'ปกติ'));
      if (typeof summaryActiveWebFilter !== 'undefined' && summaryActiveWebFilter !== 'ALL') filteredData = filteredData.filter((item => item.website === summaryActiveWebFilter));
      const targetWebOrder = (typeof TEAM_LIST !== 'undefined' ? TEAM_LIST : []).slice();
      smWebList().concat(filteredData.map((x => x.website))).forEach((w => {
        if (w && !targetWebOrder.some((t => t.toLowerCase() === String(w).toLowerCase()))) targetWebOrder.push(w);
      }));
      const B0 = 5;
      const E = B0 + targetWebOrder.length * 3;
      const dutyAssignmentMap = await window.loadDutyAssignmentMap(filteredData, shiftFilter);
      let empGroups = {};
      filteredData.forEach((item => {
        if (!empGroups[item.empName]) {
          empGroups[item.empName] = {
            name: item.empName,
            shift: !item.shift || item.shift === 'UNKNOWN' ? 'UNKNOWN' : String(item.shift).replace('กะ', ''),
            odType: item.odType || 'ปกติ',
            totalApproved: 0,
            totalReject: 0,
            grandTotal: 0,
            websData: {}
          };
          targetWebOrder.forEach((w => {
            empGroups[item.empName].websData[w] = {
              approved: 0,
              reject: 0,
              total: 0
            };
          }));
        }
        empGroups[item.empName].totalApproved += item.approvedCount || 0;
        empGroups[item.empName].totalReject += item.rejectCount || 0;
        empGroups[item.empName].grandTotal += item.count || 0;
        const webKey = targetWebOrder.find((w => w.toLowerCase() === item.website.toLowerCase()));
        if (webKey) {
          empGroups[item.empName].websData[webKey].approved += item.approvedCount || 0;
          empGroups[item.empName].websData[webKey].reject += item.rejectCount || 0;
          empGroups[item.empName].websData[webKey].total += item.count || 0;
        }
      }));
      const wb = new ExcelJS.Workbook;
      const ws2 = wb.addWorksheet('ตารางอ้างอิง');
      const ws = wb.addWorksheet(`สรุปยอดแยกเว็บ`);
      wb.views = [ {
        activeTab: 0,
        firstSheet: 0
      } ];
      let headers = [ 'ลำดับ', 'ชื่อพนักงาน', 'งานหลัก', 'งานรอง', 'กะ' ];
      targetWebOrder.forEach((w => {
        headers.push(`${w} (สำเร็จ)`);
        headers.push(`${w} (ปฏิเสธ)`);
        headers.push(`${w} (รวม)`);
      }));
      headers.push('รวมสำเร็จ');
      headers.push('รวมปฏิเสธ');
      headers.push('รวมทั้งสิ้น');
      const LASTCOL = headers.length;
      let titleDateStr = '';
      if (viewMode === 'preview' && window.uploadedFileDates && window.uploadedFileDates.size > 0) {
        const datesArr = Array.from(window.uploadedFileDates).sort();
        if (datesArr.length === 1) {
          const [y, m, d] = datesArr[0].split('-');
          titleDateStr = `วันที่ ${d} เดือน ${m} ${y}`;
        } else {
          const formattedDates = datesArr.map((d => {
            const [yy, mm, dd] = d.split('-');
            return `${dd}/${mm}/${yy}`;
          }));
          titleDateStr = `ข้อมูลรวมหลายวัน: ${formattedDates.join(', ')}`;
        }
      } else {
        const dateVal = document.getElementById('summaryDateFilter').value;
        if (dateVal) {
          const [y, m, d] = dateVal.split('-');
          titleDateStr = `วันที่ ${d} เดือน ${m} ${y}`;
        } else {
          titleDateStr = 'ข้อมูลพรีวิว (ยังไม่ได้บันทึก)';
        }
      }
      const thin = c => ({
        style: 'thin',
        color: {
          argb: c
        }
      });
      const solid = c => ({
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb: c
        }
      });
      const shiftCellStyle = cell => {
        cell.font = {
          bold: true
        };
        const _d = (window.getShifts ? window.getShifts() : []).find((x => x.short === cell.value || x.id === cell.value));
        if (_d) {
          const hex = String(_d.color || '#64748b').replace('#', '').toUpperCase().padStart(6, '0');
          cell.fill = solid('FFF8FAFC');
          cell.font.color = {
            argb: 'FF' + hex
          };
          cell.value = _d.short;
        } else if (cell.value === 'อิสระ' || cell.value === 'all') {
          cell.fill = solid('FFECFDF5');
          cell.font.color = {
            argb: 'FF059669'
          };
          cell.value = 'อิสระ';
        }
      };
      const titleRow = ws.addRow([ titleDateStr ]);
      ws.mergeCells(1, 1, 1, LASTCOL);
      titleRow.height = 30;
      titleRow.getCell(1).font = {
        size: 16,
        bold: true,
        color: {
          argb: 'FF000000'
        }
      };
      titleRow.getCell(1).fill = solid('FFFFFF00');
      titleRow.getCell(1).alignment = {
        horizontal: 'center',
        vertical: 'middle'
      };
      titleRow.getCell(1).border = {
        top: {
          style: 'medium'
        },
        left: {
          style: 'medium'
        },
        bottom: {
          style: 'medium'
        },
        right: {
          style: 'medium'
        }
      };
      const headerRow = ws.addRow(headers);
      headerRow.height = 25;
      const headerColors = [ 'FFDBEAFE', 'FFDCFCE7', 'FFFEE2E2', 'FFFEF3C7', 'FFF3E8FF', 'FFFFEDD5', 'FFCCFBF1', 'FFE0E7FF', 'FFFCE7F3', 'FFE2E8F0' ];
      const dataBgColors = [ 'FFF0F9FF', 'FFF0FDF4', 'FFFEF2F2', 'FFFFFBEB', 'FFFAF5FF', 'FFFFF7ED', 'FFF0FDFA', 'FFEEF2FF', 'FFFDF2F8', 'FFF8FAFC' ];
      headerRow.eachCell(((cell, colNumber) => {
        cell.font = {
          bold: true
        };
        cell.alignment = {
          horizontal: 'center',
          vertical: 'middle',
          wrapText: true
        };
        if (colNumber <= B0) {
          cell.fill = solid('FF1F2937');
          cell.font.color = {
            argb: 'FFFFFFFF'
          };
          cell.border = {
            top: {
              style: 'medium'
            },
            left: {
              style: 'medium'
            },
            bottom: {
              style: 'medium'
            },
            right: thin('FF94A3B8')
          };
        } else if (colNumber <= E) {
          const webIndex = Math.floor((colNumber - B0 - 1) / 3);
          const isLastInGroup = (colNumber - B0 - 1) % 3 === 2;
          const isFirstInGroup = (colNumber - B0 - 1) % 3 === 0;
          cell.fill = solid(headerColors[webIndex % headerColors.length]);
          cell.font.color = {
            argb: 'FF0F172A'
          };
          cell.border = {
            top: {
              style: 'medium'
            },
            bottom: {
              style: 'medium'
            },
            right: {
              style: isLastInGroup ? 'medium' : 'thin',
              color: {
                argb: 'FF94A3B8'
              }
            },
            left: {
              style: isFirstInGroup ? 'medium' : 'thin',
              color: {
                argb: 'FF94A3B8'
              }
            }
          };
        } else {
          cell.fill = solid('FFDC2626');
          cell.font.color = {
            argb: 'FFFFFFFF'
          };
          cell.border = {
            top: {
              style: 'medium'
            },
            left: {
              style: 'medium'
            },
            bottom: {
              style: 'medium'
            },
            right: {
              style: 'medium'
            }
          };
        }
      }));
      ws.views = [ {
        state: 'frozen',
        xSplit: B0,
        ySplit: 2,
        zoomScale: 80,
        zoomScaleNormal: 80,
        showGridLines: false
      } ];
      const SHIFT_ORDER = [ 'เช้า', 'กลาง', 'ดึก', 'อิสระ', 'all', 'UNKNOWN' ];
      const shiftRank = sh => {
        const i = SHIFT_ORDER.indexOf(String(sh || 'UNKNOWN'));
        return i === -1 ? 99 : i;
      };
      const _uList = typeof GLOBAL_USER_LIST !== 'undefined' && Array.isArray(GLOBAL_USER_LIST) ? GLOBAL_USER_LIST : [];
      const _uDept = {};
      _uList.forEach((u => {
        if (u && u.username) _uDept[String(u.username).toLowerCase().trim()] = window.normDept(u.department);
      }));
      Object.values(empGroups).forEach((e => {
        e.dept = _uDept[String(e.name).toLowerCase().trim()] || 'ไม่ระบุแผนก';
      }));
      const deptRank = d => {
        // เรียงตามลำดับในรายการแผนก (แผนกปฏิบัติการมาก่อนผู้สอนในสังกัดเดียวกัน) · ไม่รู้จัก → ท้าย
        const ids = window.getDeptIds();
        const fam = window.deptFamily(d), i = ids.indexOf(fam), j = ids.indexOf(d);
        return [ i < 0 ? 999 : i, window.deptIsOps(d) ? 0 : 1, j < 0 ? 999 : j, d ];
      };
      const deptCmp = (a, b) => {
        const x = deptRank(a), y = deptRank(b);
        return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || String(x[3]).localeCompare(String(y[3]));
      };
      const sortedEmps = Object.values(empGroups).sort(((a, b) => shiftRank(a.shift) - shiftRank(b.shift) || deptCmp(a.dept, b.dept) || b.totalApproved - a.totalApproved));
      const groupKey = e => `${e.shift}|${e.dept}`;
      const groupCount = {};
      sortedEmps.forEach((e => {
        groupCount[groupKey(e)] = (groupCount[groupKey(e)] || 0) + 1;
      }));
      const shiftLabel = sh => sh === 'UNKNOWN' ? 'ไม่ระบุกะ' : sh === 'all' || sh === 'อิสระ' ? 'กะอิสระ' : 'กะ' + sh;
      const seqInShift = (() => {
        const c = {};
        return k => c[k] = (c[k] || 0) + 1;
      })();
      const addShiftDivider = (sheet, lastCol, emp, labelCol) => {
        const row = sheet.addRow([]);
        row.height = 15;
        for (let c = 1; c <= lastCol; c++) row.getCell(c).fill = solid('FF000000');
        const k = groupKey(emp);
        const cell = row.getCell(labelCol || 2);
        cell.value = `${shiftLabel(emp.shift)} · ${emp.dept} · ${groupCount[k]} คน`;
        cell.font = {
          size: 9,
          bold: true,
          color: {
            argb: 'FFFDE047'
          }
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: 'left'
        };
      };
      let prevShiftMain = null;
      sortedEmps.forEach((emp => {
        if (prevShiftMain !== groupKey(emp)) addShiftDivider(ws, LASTCOL, emp);
        prevShiftMain = groupKey(emp);
        const dutyInfo = dutyAssignmentMap[emp.name.toLowerCase()] || {};
        let rowData = [ seqInShift(groupKey(emp)), emp.name, dutyInfo.main || '-', dutyInfo.secondary || '-', emp.shift ];
        targetWebOrder.forEach((w => {
          rowData.push(emp.websData[w].approved);
          rowData.push(emp.websData[w].reject);
          rowData.push(emp.websData[w].total);
        }));
        rowData.push(emp.totalApproved);
        rowData.push(emp.totalReject);
        rowData.push(emp.grandTotal);
        const empRow = ws.addRow(rowData);
        empRow.eachCell(((cell, colNumber) => {
          cell.alignment = {
            vertical: 'middle',
            horizontal: 'center'
          };
          if (colNumber <= B0) {
            cell.border = {
              top: thin('FFCBD5E1'),
              bottom: thin('FFCBD5E1'),
              left: thin('FFCBD5E1'),
              right: thin('FFCBD5E1')
            };
            if (colNumber === 2) {
              cell.font = {
                bold: true
              };
              cell.alignment = {
                vertical: 'middle',
                horizontal: 'left'
              };
            }
            if (colNumber === 3 || colNumber === 4) {
              const has = cell.value && cell.value !== '-';
              if (has) {
                cell.fill = solid(colNumber === 3 ? 'FFEDE9FE' : 'FFF1F5F9');
                cell.font = {
                  bold: true,
                  color: {
                    argb: colNumber === 3 ? 'FF6D28D9' : 'FF475569'
                  }
                };
              } else cell.font = {
                color: {
                  argb: 'FFCBD5E1'
                }
              };
            }
            if (colNumber === 5) shiftCellStyle(cell);
          } else if (colNumber <= E) {
            const webIndex = Math.floor((colNumber - B0 - 1) / 3);
            const colIdxInGroup = (colNumber - B0 - 1) % 3;
            cell.fill = solid(dataBgColors[webIndex % dataBgColors.length]);
            cell.border = {
              top: thin('FFCBD5E1'),
              bottom: thin('FFCBD5E1'),
              right: {
                style: colIdxInGroup === 2 ? 'medium' : 'thin',
                color: {
                  argb: 'FF94A3B8'
                }
              },
              left: {
                style: colIdxInGroup === 0 ? 'medium' : 'thin',
                color: {
                  argb: 'FF94A3B8'
                }
              }
            };
            if (cell.value > 0) {
              if (colIdxInGroup === 0) cell.font = {
                color: {
                  argb: 'FF16A34A'
                },
                bold: true
              };
              if (colIdxInGroup === 1) cell.font = {
                color: {
                  argb: 'FFDC2626'
                },
                bold: true
              };
              if (colIdxInGroup === 2) cell.font = {
                color: {
                  argb: 'FF2563EB'
                },
                bold: true
              };
            } else {
              cell.font = {
                color: {
                  argb: 'FF94A3B8'
                }
              };
            }
          } else {
            cell.border = {
              top: thin('FFCBD5E1'),
              bottom: thin('FFCBD5E1'),
              left: thin('FFCBD5E1'),
              right: thin('FFCBD5E1')
            };
            if (colNumber === E + 3) cell.fill = solid('FFFDE047');
            if (cell.value > 0) {
              if (colNumber === E + 1) cell.font = {
                color: {
                  argb: 'FF16A34A'
                },
                bold: true
              };
              if (colNumber === E + 2) cell.font = {
                color: {
                  argb: 'FFDC2626'
                },
                bold: true
              };
              if (colNumber === E + 3) cell.font = {
                color: {
                  argb: 'FF000000'
                },
                bold: true
              };
            }
          }
        }));
      }));
      const refTitle = ws2.addRow([ 'ตารางอ้างอิง — ชื่อพนักงาน / กะ / ยอดรวมแต่ละเว็บ   ·   ' + titleDateStr ]);
      const REF_TOT = 4 + targetWebOrder.length;
      ws2.mergeCells(refTitle.number, 1, refTitle.number, REF_TOT);
      refTitle.height = 24;
      refTitle.getCell(1).font = {
        size: 13,
        bold: true,
        color: {
          argb: 'FFFFFFFF'
        }
      };
      refTitle.getCell(1).fill = solid('FF1F2937');
      refTitle.getCell(1).alignment = {
        horizontal: 'left',
        vertical: 'middle',
        indent: 1
      };
      const refHead = ws2.addRow([ 'กะ (อ้างอิง)', 'ลำดับ', 'ชื่อพนักงาน (อ้างอิง)' ].concat(targetWebOrder.map((w => `${w} (สรุปยอด)`)), [ 'รวม (สรุปยอด)' ]));
      refHead.height = 25;
      refHead.eachCell(((cell, colNumber) => {
        cell.font = {
          bold: true
        };
        cell.alignment = {
          horizontal: 'center',
          vertical: 'middle',
          wrapText: true
        };
        if (colNumber <= 3) {
          cell.fill = solid('FF1F2937');
          cell.font.color = {
            argb: 'FFFFFFFF'
          };
        } else if (colNumber === REF_TOT) {
          cell.fill = solid('FFDC2626');
          cell.font.color = {
            argb: 'FFFFFFFF'
          };
        } else {
          cell.fill = solid(headerColors[(colNumber - 4) % headerColors.length]);
          cell.font.color = {
            argb: 'FF0F172A'
          };
        }
        cell.border = {
          top: {
            style: 'medium'
          },
          bottom: {
            style: 'medium'
          },
          left: thin('FF94A3B8'),
          right: thin('FF94A3B8')
        };
      }));
      const refColTot = new Array(targetWebOrder.length).fill(0);
      const refSeq = (() => {
        const c = {};
        return k => c[k] = (c[k] || 0) + 1;
      })();
      let prevShiftRef = null;
      sortedEmps.forEach(((emp, i) => {
        if (prevShiftRef !== groupKey(emp)) addShiftDivider(ws2, REF_TOT, emp, 3);
        prevShiftRef = groupKey(emp);
        const webVals = targetWebOrder.map((w => emp.websData[w].total));
        webVals.forEach(((v, j) => {
          refColTot[j] += v;
        }));
        const r = ws2.addRow([ emp.shift, refSeq(groupKey(emp)), emp.name ].concat(webVals, [ webVals.reduce(((a, b) => a + b), 0) ]));
        r.eachCell(((cell, colNumber) => {
          cell.alignment = {
            vertical: 'middle',
            horizontal: colNumber === 3 ? 'left' : 'center'
          };
          cell.border = {
            top: thin('FFCBD5E1'),
            bottom: thin('FFCBD5E1'),
            left: thin('FFCBD5E1'),
            right: thin('FFCBD5E1')
          };
          if (colNumber === 3) cell.font = {
            bold: true
          }; else if (colNumber === 1) shiftCellStyle(cell); else if (colNumber === REF_TOT) {
            cell.fill = solid('FFFDE047');
            cell.font = {
              bold: true,
              color: {
                argb: 'FF000000'
              }
            };
          } else if (colNumber > 3) {
            cell.fill = solid(dataBgColors[(colNumber - 4) % dataBgColors.length]);
            cell.font = cell.value > 0 ? {
              color: {
                argb: 'FF2563EB'
              },
              bold: true
            } : {
              color: {
                argb: 'FF94A3B8'
              }
            };
          }
        }));
      }));
      {
        const grand = refColTot.reduce(((a, b) => a + b), 0);
        const tr = ws2.addRow([ '', '', 'รวมทุกคน' ].concat(refColTot, [ grand ]));
        tr.height = 22;
        tr.eachCell({
          includeEmpty: true
        }, ((cell, colNumber) => {
          if (colNumber > REF_TOT) return;
          cell.font = {
            bold: true,
            color: {
              argb: 'FFFFFFFF'
            }
          };
          cell.fill = solid('FF1F2937');
          cell.alignment = {
            vertical: 'middle',
            horizontal: colNumber === 3 ? 'left' : 'center'
          };
          cell.border = {
            top: {
              style: 'medium'
            },
            bottom: {
              style: 'medium'
            },
            left: thin('FF475569'),
            right: thin('FF475569')
          };
          if (colNumber === REF_TOT) {
            cell.fill = solid('FFDC2626');
          }
        }));
      }
      ws2.views = [ {
        state: 'frozen',
        xSplit: 3,
        ySplit: 2,
        zoomScale: 80,
        zoomScaleNormal: 80,
        showGridLines: false
      } ];
      for (let c = 1; c <= REF_TOT; c++) ws2.getColumn(c).width = c === 1 ? 11 : c === 2 ? 8 : c === 3 ? 30 : c === REF_TOT ? 14 : 12;
      for (let c = 1; c <= LASTCOL; c++) {
        const col = ws.getColumn(c);
        if (c === 1) col.width = 8; else if (c === 2) col.width = 22; else if (c === 3 || c === 4) col.width = 12; else if (c === 5) col.width = 11; else if (c > E) col.width = 14; else col.width = 11;
      }
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([ buffer ], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `สรุปยอดรวมแต่ละเว็บ_${titleDateStr.replace(/[\\/:*?"<>|]/g, '-').slice(0, 60)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout((() => URL.revokeObjectURL(url)), 2e3);
      Swal.fire({
        icon: 'success',
        title: 'ดาวน์โหลดไฟล์ Excel สำเร็จ!',
        timer: 1500,
        showConfirmButton: false
      });
    } catch (error) {
      Swal.fire('เกิดข้อผิดพลาด', 'ดาวน์โหลด Excel ไม่สำเร็จ: ' + error.message, 'error');
    }
  }));
};


window.openManageLogoModal = function(webName) {
  const webs = smWebList();
  const logos = window.summaryWebLogos || {};
  const esc = v => String(v).replace(/[&<>"']/g, (c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c])));
  const picker = document.getElementById('webLogoPicker');
  if (picker) picker.innerHTML = webs.map((w => `<button type="button" class="lg-w" data-web="${esc(w)}" onclick="smPickLogoWeb('${esc(w)}')">\n            <span class="lg-img">${logos[w] ? `<img src="${esc(logos[w])}" alt="">` : `<i>${esc(String(w).slice(0, 3))}</i>`}</span>${esc(w)}</button>`)).join('');
  const first = webName || (typeof summaryActiveWebFilter !== 'undefined' && summaryActiveWebFilter !== 'ALL' ? summaryActiveWebFilter : webs[0]);
  window.smPickLogoWeb(first);
  document.getElementById('webLogoModal').classList.remove('hidden');
};

window.smPickLogoWeb = function(web) {
  document.getElementById('webLogoKey').value = web;
  document.getElementById('webLogoTargetName').innerText = web;
  document.getElementById('webLogoUrlInput').value = '';
  document.getElementById('webLogoFileInput').value = '';
  document.querySelectorAll('#webLogoPicker .lg-w').forEach((b => b.classList.toggle('on', b.dataset.web === web)));
  const currentLogo = window.summaryWebLogos && window.summaryWebLogos[web];
  const previewBox = document.getElementById('currentWebLogoPreviewBox');
  const previewImg = document.getElementById('currentWebLogoPreview');
  if (currentLogo) {
    previewImg.src = currentLogo;
    previewBox.classList.remove('hidden');
  } else {
    previewBox.classList.add('hidden');
  }
};

window.fetchMultipleHistoricalSummary = async function() {
  const dates = Array.from(window.selectedSummaryDates);
  if (dates.length === 0) return Swal.fire('เตือน', 'กรุณาเลือกวันที่อย่างน้อย 1 วัน', 'warning');
  Swal.fire({
    title: 'กำลังรวมข้อมูล...',
    text: `ดึงข้อมูล ${dates.length} วันมาบวกทบกัน`,
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    if (typeof window.refreshUserListForSummary === 'function') {
      await window.refreshUserListForSummary();
    } else if (typeof fetchUsers === 'function') {
      try {
        await fetchUsers(true);
      } catch (e) {
        console.warn('fetchUsers refresh failed', e);
      }
    }
    const yesterdayDates = dates.map((d => window.getYesterdayDateStr(d)));
    const [mainRes, schRes, yestRes] = await Promise.all([ window.selectAllRows((() => appDB.from('transaction_daily_summary').select('date, employee_name, website, count, approved_count, reject_count, total_amount').in('date', dates).order('id', {
      ascending: true
    }))), window.selectAllRows((() => appDB.from('schedules').select('work_date, staff_name, shift_name').in('work_date', dates).order('id', {
      ascending: true
    }))), window.selectAllRows((() => appDB.from('transaction_daily_summary').select('date, employee_name, website, count').in('date', yesterdayDates).order('id', {
      ascending: true
    }))) ]);
    if (mainRes.error) throw mainRes.error;
    const data = mainRes.data || [];
    const schData = schRes.data || [];
    const yestData = yestRes.data || [];
    let schMap = {};
    schData.forEach((s => schMap[`${s.work_date}_${(s.staff_name || '').toLowerCase().trim()}`] = s.shift_name));
    let yestMap = {};
    yestData.forEach((r => {
      const key = window.cleanKeyStr(r.employee_name, r.website);
      if (!yestMap[key]) yestMap[key] = 0;
      yestMap[key] += parseInt(r.count) || 0;
    }));
    let groupedData = {};
    const sortedDatesForTitle = dates.sort(((a, b) => new Date(b) - new Date(a))).map((d => {
      const [y, m, day] = d.split('-');
      return `${day}/${m}/${y}`;
    })).join(', ');
    const combinedDateLabel = `ข้อมูลรวมหลายวัน: ${sortedDatesForTitle}`;
    if (data && data.length > 0) {
      data.forEach((r => {
        const key = window.cleanKeyStr(r.employee_name, r.website);
        let empKey = (r.employee_name || '').toLowerCase().trim();
        const realUser = typeof getRealDbUser === 'function' ? getRealDbUser(r.employee_name) : null;
        const actualShift = window.summaryShiftOf(r, empKey, realUser, schMap);
        if (!groupedData[key]) {
          groupedData[key] = {
            date: combinedDateLabel,
            empName: r.employee_name,
            website: r.website,
            system: r.system || 'UNKNOWN',
            count: 0,
            totalAmount: 0,
            approvedCount: 0,
            rejectCount: 0,
            shift: actualShift,
            yestCount: yestMap[key] || 0
          };
        }
        groupedData[key].count += parseInt(r.count) || 0;
        groupedData[key].totalAmount += parseFloat(r.total_amount) || 0;
        groupedData[key].approvedCount += r.approved_count !== null ? parseInt(r.approved_count) : parseInt(r.count) || 0;
        groupedData[key].rejectCount += parseInt(r.reject_count) || 0;
      }));
    }
    pendingSummaryData = Object.values(groupedData);
    viewMode = 'monthly_history';
    window.uploadedFileDates.clear();
    renderSummaryDashboard();
    fetchLeaderboardData();
    Swal.close();
  } catch (e) {
    Swal.fire('Error', e.message, 'error');
  }
};

window.deleteSummaryDate = function(dateStr) {
  const [y, m, day] = dateStr.split('-');
  const displayDate = `${day}/${m}/${y}`;
  Swal.fire({
    title: `ลบข้อมูลวันที่ ${displayDate}?`,
    text: "ข้อมูลสรุปยอดของวันนี้จะถูกลบทิ้งอย่างถาวร!",
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#ef4444',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ลบทิ้งเลย',
    cancelButtonText: 'ยกเลิก',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-3xl'
    }
  }).then((async result => {
    if (result.isConfirmed) {
      Swal.fire({
        title: 'กำลังลบ...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
      try {
        const {error: delErr} = await appDB.from('transaction_daily_summary').delete().eq('date', dateStr);
        if (delErr) throw delErr;
        // ลบ snapshot แยกช่วง (summary_parts_v1_<วันที่>) ด้วย ไม่งั้นอัปไฟล์เดิมซ้ำหลังลบ ระบบจะคิดว่าเคยบันทึกแล้ว → ไม่บันทึกอะไรเลย
        const {error: pdErr} = await appDB.from('settings').delete().eq('key', `summary_parts_v1_${dateStr}`);
        if (pdErr) console.warn('delete summary_parts', pdErr.message);
        await appDB.from('settings').update({
          value: '[]'
        }).eq('key', 'saved_excel_files');
        if (window.clearQueryCache) window.clearQueryCache('sum_');
        if (window._sumCache) delete window._sumCache[`daily_${dateStr}`];
        window.selectedSummaryDates.delete(dateStr);
        window.pendingFileNames = [];
        window.uploadedFileDates.clear();
        if (typeof fetchAvailableDates === 'function') await fetchAvailableDates(true);
        if (pendingSummaryData.length === 0) {
          renderSummaryDashboard();
          Swal.fire({
            icon: 'success',
            title: 'ลบสำเร็จ',
            timer: 1500,
            showConfirmButton: false
          });
        } else {
          clearSummaryData();
          Swal.close();
        }
      } catch (e) {
        Swal.fire('Error', e.message, 'error');
      }
    }
  }));
};

window.toggleSummaryDate = function(dateStr) {
  if (window.selectedSummaryDates.has(dateStr)) window.selectedSummaryDates.delete(dateStr); else window.selectedSummaryDates.add(dateStr);
  window.renderDateSelector();
};

window.saveWebLogo = async function() {
  const web = document.getElementById('webLogoKey').value;
  const urlInput = document.getElementById('webLogoUrlInput').value.trim();
  const fileInput = document.getElementById('webLogoFileInput');
  if (!urlInput && (!fileInput.files || fileInput.files.length === 0)) {
    return Swal.fire('เตือน', 'กรุณาใส่ลิงก์ URL หรือ อัปโหลดรูปภาพ', 'warning');
  }
  Swal.fire({
    title: 'กำลังบันทึกโลโก้...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  let finalUrl = urlInput;
  try {
    if (fileInput.files && fileInput.files.length > 0) {
      let file = fileInput.files[0];
      if (typeof window.compressImage === 'function') {
        const before = file.size;
        file = await window.compressImage(file, {
          maxWidth: 400,
          maxHeight: 400,
          quality: .9,
          skipUnderKB: 60
        });
        if (file.size < before) {
          Swal.update({
            html: `<div class="text-sm">ย่อรูปจาก ${(before / 1024).toFixed(0)} KB → <b class="text-emerald-400">${(file.size / 1024).toFixed(0)} KB</b><br>กำลังอัปโหลด...</div>`
          });
        }
      }
      const fileExt = file.name.split('.').pop() || 'webp';
      const fileName = `logo_${web}_${Date.now()}.${fileExt}`;
      const {error: uploadError} = await appDB.storage.from('staff_images').upload(`logos/${fileName}`, await window.compressImageFile(file, {
        maxDim: 900,
        quality: .85
      }), {
        cacheControl: '31536000',
        upsert: true
      });
      if (uploadError) throw new Error('อัปโหลดรูปไม่สำเร็จ: ' + uploadError.message);
      const {data: publicUrlData} = appDB.storage.from('staff_images').getPublicUrl(`logos/${fileName}`);
      finalUrl = publicUrlData.publicUrl;
    }
    window.summaryWebLogos = window.summaryWebLogos || {};
    window.summaryWebLogos[web] = finalUrl;
    if (typeof SETTINGS !== 'undefined') {
      SETTINGS['summary_web_logos'] = JSON.stringify(window.summaryWebLogos);
    }
    const {error: lgErr} = await appDB.from('settings').upsert([ {
      key: 'summary_web_logos',
      value: JSON.stringify(window.summaryWebLogos)
    } ]);
    if (lgErr) throw lgErr;
    if (window.clearQueryCache) window.clearQueryCache('sum_logos');
    document.getElementById('webLogoModal').classList.add('hidden');
    if (typeof window.renderSummaryDashboard === 'function') window.renderSummaryDashboard();
    Swal.fire({
      icon: 'success',
      title: 'บันทึกโลโก้สำเร็จ!',
      timer: 1500,
      showConfirmButton: false
    });
  } catch (err) {
    Swal.fire('Error', err.message, 'error');
  }
};
