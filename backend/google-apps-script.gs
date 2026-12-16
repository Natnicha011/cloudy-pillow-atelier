// Google Apps Script Backend สำหรับร้าน Cloudy Pillow Atelier
// วิธีใช้งาน:
// 1. สร้าง Google Sheet ใหม่ -> เมนู Extensions -> Apps Script
// 2. วางโค้ดนี้ลงใน Code.gs แล้วกด Deploy -> New deployment -> Web app
//    (Execute as: Me, Who has access: Anyone)
// 3. นำ Web App URL ที่ได้ไปวางในหน้า admin.html -> ตั้งค่าหลังบ้าน -> Cloud API URL

function getOrCreateSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length) {
      sheet.appendRow(headers);
    }
  }
  return sheet;
}

function doGet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var stockSheet = getOrCreateSheet(ss, 'Stock', ['ProductID', 'Stock', 'UpdatedAt']);
  var rows = stockSheet.getDataRange().getValues();
  var stockMap = {};

  for (var i = 1; i < rows.length; i++) {
    var pid = String(rows[i][0] || '').trim();
    if (!pid) continue;
    stockMap[pid] = { stock: Number(rows[i][1]) || 0 };
  }

  return ContentService.createTextOutput(
    JSON.stringify({ status: 'success', stock: stockMap })
  ).setMimeType(ContentService.MimeType.JSON);
}

function upsertStockRow(stockSheet, productId, newQty) {
  var rows = stockSheet.getDataRange().getValues();
  var now = new Date().toISOString();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === String(productId).trim()) {
      stockSheet.getRange(i + 1, 2).setValue(Number(newQty) || 0);
      stockSheet.getRange(i + 1, 3).setValue(now);
      return;
    }
  }
  stockSheet.appendRow([productId, Number(newQty) || 0, now]);
}

function doPost(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var payload = {};
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ status: 'error', message: 'Invalid JSON' })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  var action = payload.action || '';
  var stockSheet = getOrCreateSheet(ss, 'Stock', ['ProductID', 'Stock', 'UpdatedAt']);

  if (action === 'updateStock') {
    upsertStockRow(stockSheet, payload.productId, payload.stock);
  } else if (action === 'bulkRestock' && payload.stock) {
    Object.keys(payload.stock).forEach(function (pid) {
      upsertStockRow(stockSheet, pid, payload.stock[pid]);
    });
  } else if (action === 'createOrder' && payload.order) {
    var ordersSheet = getOrCreateSheet(ss, 'Orders', [
      'OrderID', 'DateTime', 'MemberEmail', 'CustomerName', 'Phone', 'Address', 'Note', 'Items', 'Payment', 'PromoCode', 'NetTotal', 'Status'
    ]);
    var o = payload.order;
    ordersSheet.appendRow([
      o.orderId || '',
      o.dateTime || '',
      o.memberEmail || '',
      o.customerName || '',
      o.phone || '',
      o.address || '',
      o.note || '',
      o.itemsSummary || '',
      o.paymentMethod || '',
      o.promoCode || '',
      Number(o.netTotal) || 0,
      o.status || 'pending'
    ]);

    // ตัดสต็อกในชีต Stock ด้วย
    if (Array.isArray(payload.items)) {
      var rows = stockSheet.getDataRange().getValues();
      payload.items.forEach(function (item) {
        for (var i = 1; i < rows.length; i++) {
          if (String(rows[i][0]).trim() === String(item.id).trim()) {
            var nextQty = Math.max(0, (Number(rows[i][1]) || 0) - (Number(item.qty) || 0));
            stockSheet.getRange(i + 1, 2).setValue(nextQty);
            stockSheet.getRange(i + 1, 3).setValue(new Date().toISOString());
          }
        }
      });
    }
  } else if (action === 'updateOrderStatus') {
    var ordersSheet = getOrCreateSheet(ss, 'Orders', [
      'OrderID', 'DateTime', 'MemberEmail', 'CustomerName', 'Phone', 'Address', 'Note', 'Items', 'Payment', 'PromoCode', 'NetTotal', 'Status'
    ]);
    var orderRows = ordersSheet.getDataRange().getValues();
    for (var j = 1; j < orderRows.length; j++) {
      if (String(orderRows[j][0]).trim() === String(payload.orderId || '').trim()) {
        ordersSheet.getRange(j + 1, 12).setValue(payload.status || 'pending');
        break;
      }
    }
  } else if (action === 'registerMember' && payload.member) {
    var membersSheet = getOrCreateSheet(ss, 'Members', ['Name', 'Email', 'Phone', 'Address', 'CreatedAt']);
    var m = payload.member;
    membersSheet.appendRow([m.name || '', m.email || '', m.phone || '', m.address || '', m.createdAt || '']);
  } else if (action === 'saveInquiry' && payload.inquiry) {
    var inqSheet = getOrCreateSheet(ss, 'Inquiries', ['TicketID', 'Name', 'Contact', 'Topic', 'Message', 'CreatedAt']);
    var inq = payload.inquiry;
    inqSheet.appendRow([inq.ticketId || '', inq.name || '', inq.contact || '', inq.topic || '', inq.message || '', inq.createdAt || '']);
  }

  return ContentService.createTextOutput(
    JSON.stringify({ status: 'success', action: action })
  ).setMimeType(ContentService.MimeType.JSON);
}
