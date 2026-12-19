function doGet(e) {
  const template = HtmlService.createTemplateFromFile('Index');
  const email = ((e && e.parameter && e.parameter.useremail) || "").trim();
  const pass  = ((e && e.parameter && e.parameter.userpass)  || "").trim();

  const authStatus = validateLogin(email, pass);
  authStatus.email = email;
  template.auth = authStatus;

  return template.evaluate()
    .setTitle('Logistics Management System')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function validateLogin(email, password) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
  if (!sheet) return { success: false, reason: "'Users' sheet not found" };

  const data = sheet.getDataRange().getValues();
  email = String(email).trim().toLowerCase();
  password = String(password).trim();

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim().toLowerCase() === email) {
      if (String(data[i][2]).trim() !== password) {
        return { success: false, reason: "Password mismatch" };
      }
      const role = String(data[i][3]).trim().toLowerCase() === 'admin' ? 'Admin' : 'Doer';
      return { success: true, user: { email: data[i][0], name: data[i][1], role: role } };
    }
  }
  return { success: false, reason: "Email not found in Users sheet" };
}

// Global Activity Logger
function logActivity(userEmail, action, targetId, details) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('ActivityLog');
  sheet.appendRow([new Date(), userEmail, action, targetId, typeof details === 'object' ? JSON.stringify(details) : details]);
}

// 4. Helper to get role
function getUserRole(email) {
  const data = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users').getDataRange().getValues();
  const user = data.find(r => r[0] === email);
  return user ? user[3] : null;
}

// Safely converts Dates to strings so google.script.run doesn't crash and return null
function sanitizeData(dataArray) {
  return dataArray.map(row => {
    return row.map(cell => {
      if (cell instanceof Date) {
        // Convert to ISO string (YYYY-MM-DD)
        const d = new Date(cell.getTime() - (cell.getTimezoneOffset() * 60000));
        return d.toISOString().split('T')[0];
      }
      return cell;
    });
  });
}

/**
 * Fetches and filters data based on User Role (Admin vs Doer)
 * @param {string} userEmail - The email of the logged-in user
 */
function getData(userEmail) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const finalSheet = ss.getSheetByName('Final sheet') || ss.getSheets().find(s => s.getName().trim().toLowerCase() === 'final sheet');
    const userSheet = ss.getSheetByName('Users');
    
    if (!finalSheet || !userEmail) return { headers: [], data: [], payments: {}, tripTotals: {} };

    // 1. GET USER ROLE (Case-Insensitive)
    let role = 'Doer'; // Default to restrictive
    if (userSheet) {
      const userData = userSheet.getDataRange().getValues();
      for (let i = 1; i < userData.length; i++) {
        if (userData[i][0].toString().toLowerCase() === userEmail.toLowerCase()) {
          role = userData[i][3].toString().trim().toLowerCase();
          break;
        }
      }
    }

    let values = finalSheet.getDataRange().getValues();
    if (!values || values.length <= 1) {
      return { headers: (values && values[0]) ? values[0] : [], data: [], payments: {}, tripTotals: {} };
    }

    const headers = values[0];
    const cleanHeaders = headers.map(h => h.toString().trim().toUpperCase());
    
    // Map Critical Column Indices
    const tripIdIdx = cleanHeaders.indexOf('TRIP ID');
    const freightIdx = cleanHeaders.indexOf('FREIGHT AMOUNT');
    const hamalliIdx = cleanHeaders.indexOf('HAMALLI');
    const addedByIdx = cleanHeaders.indexOf('ADDED BY'); // The column where email is stored

    let dataRows = values.slice(1);

    // 2. ROLE-BASED FILTERING
    // If user is not an admin, filter rows based on "ADDED BY" column
    if (role !== 'admin') {
      if (addedByIdx === -1) {
        // Safety: If "ADDED BY" column doesn't exist, Doer sees nothing
        dataRows = [];
      } else {
        dataRows = dataRows.filter(row => 
          row[addedByIdx] && row[addedByIdx].toString().toLowerCase() === userEmail.toLowerCase()
        );
      }
    }

    // 3. FINANCIAL CALCULATIONS (Calculated only for filtered data)
    const tripTotals = {};
    let tempFreight = 0, tempTripId = "";

    dataRows.forEach(row => {
      let tid = row[tripIdIdx];
      if (tid) {
        if (!tripTotals[tid]) tripTotals[tid] = { freight: 0, hamalli: 0 };
        
        // Handle Freight Merging Logic
        if (tid === tempTripId) {
          if (row[freightIdx] === "" || row[freightIdx] === null) row[freightIdx] = tempFreight;
        } else {
          tempTripId = tid;
          tempFreight = row[freightIdx] || 0;
        }
        
        tripTotals[tid].freight = row[freightIdx] || 0;
        tripTotals[tid].hamalli += (parseFloat(row[hamalliIdx]) || 0);
      }
    });

    // Sort to show newest entries at top of table
    dataRows.reverse();

    // 4. MAP LEDGER PAYMENTS
    const ledgerSheet = ss.getSheetByName('Ledger');
    const payMap = {}; 
    if (ledgerSheet && ledgerSheet.getLastRow() > 1) {
      const lData = ledgerSheet.getDataRange().getValues();
      const lHeaders = lData[0].map(h => h.toString().trim().toUpperCase());
      const lTripIdx = lHeaders.indexOf('TRIP ID');
      const lCatIdx = lHeaders.indexOf('CATEGORY');
      const lPaidIdx = lHeaders.indexOf('PAID AMOUNT');

      lData.slice(1).forEach(row => {
        const tid = row[lTripIdx];
        if (!tid) return;
        
        // Only map payments for trips the user is allowed to see
        if (tripTotals[tid]) {
          const cat = (row[lCatIdx] || "").toString().toLowerCase();
          if (!payMap[tid]) payMap[tid] = { freight: 0, hamalli: 0 };
          if (cat === "freight") payMap[tid].freight += (parseFloat(row[lPaidIdx]) || 0);
          if (cat === "hamalli") payMap[tid].hamalli += (parseFloat(row[lPaidIdx]) || 0);
        }
      });
    }

    // 5. SANITIZE AND RETURN
    const sanitized = sanitizeData([headers, ...dataRows]);

    return {
      headers: sanitized[0],
      data: sanitized.slice(1),
      payments: payMap,
      tripTotals: tripTotals,
      userRole: role // Sending role back to frontend for UI adjustments
    };

  } catch (e) {
    console.error("getData error: " + e.message);
    return { headers: [], data: [], payments: {}, tripTotals: {} };
  }
}

// 1. Updated Mapping to include Contractor and Wages
function getDropdownMapping() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Dropdown');
  if (!sheet) return null;
  
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const cleanHeaders = headers.map(h => h.toString().trim().toUpperCase());
  
  return {
    partyCol: cleanHeaders.indexOf('PARTY NAME') + 1,
    vendorCol: cleanHeaders.indexOf('TRANSPORTER') + 1,
    phoneCol: cleanHeaders.indexOf('PHONE') + 1,
    contractorCol: cleanHeaders.indexOf('CONTRACTOR') + 1,
    wageCol: cleanHeaders.indexOf('WAGES PER CARTON') + 1,
    locationCol: cleanHeaders.indexOf('LOCATION') + 1, // Combined Column
    modeCol: cleanHeaders.indexOf('MODE') + 1, // NEW: Target Mode Column
    sheet: sheet,
    totalCols: headers.length
  };
}

// 2. Updated to fetch Contractor data
function getDropdownData() {
  try {
    const map = getDropdownMapping();
    if (!map) return { parties: [], vendors: [], contractors: [], locations: [], modes: [] };
    
    const values = map.sheet.getDataRange().getValues();
    if (values.length <= 1) return { parties: [], vendors: [], contractors: [], locations: [], modes: [] };
    
    const data = values.slice(1);
    const result = { parties: [], vendors: [], contractors: [], locations: [], modes: [] };

    data.forEach((row, index) => {
      const rowIdx = index + 2;
      if (map.partyCol > 0 && row[map.partyCol - 1]) result.parties.push({ name: row[map.partyCol - 1], rowIdx });
      if (map.vendorCol > 0 && row[map.vendorCol - 1]) {
        result.vendors.push({ name: row[map.vendorCol - 1], phone: row[map.phoneCol - 1] || "", rowIdx });
      }
      if (map.contractorCol > 0 && row[map.contractorCol - 1]) {
        result.contractors.push({ name: row[map.contractorCol - 1], wage: row[map.wageCol - 1] || 0, rowIdx });
      }
      // Combined Location
      if (map.locationCol > 0 && row[map.locationCol - 1]) {
        result.locations.push({ name: row[map.locationCol - 1], rowIdx });
      }
      // NEW: Fetch Modes
      if (map.modeCol > 0 && row[map.modeCol - 1]) result.modes.push({ name: row[map.modeCol - 1], rowIdx });
    });

    return result;
  } catch (e) {
    console.error("Fetch Error: " + e.message);
    return { parties: [], vendors: [], contractors: [], locations: [], modes: [] };
  }
}

// 3. Updated to handle Contractor Deletion
function deleteDropdownItem(rowIdx, type) {
  const map = getDropdownMapping();
  
  if (type === 'party') {
    map.sheet.getRange(rowIdx, map.partyCol).deleteCells(SpreadsheetApp.Dimension.ROWS);
  } else if (type === 'vendor') {
    const startCol = Math.min(map.vendorCol, map.phoneCol);
    map.sheet.getRange(rowIdx, startCol, 1, 2).deleteCells(SpreadsheetApp.Dimension.ROWS);
  } else if (type === 'contractor') {
    // Delete Contractor Name and Wage cells and shift up
    const startCol = Math.min(map.contractorCol, map.wageCol);
    map.sheet.getRange(rowIdx, startCol, 1, 2).deleteCells(SpreadsheetApp.Dimension.ROWS);
  } else if (type === 'location') { // Updated handle for the unified location
    map.sheet.getRange(rowIdx, map.locationCol).deleteCells(SpreadsheetApp.Dimension.ROWS);
  } else if (type === 'mode') {
    map.sheet.getRange(rowIdx, map.modeCol).deleteCells(SpreadsheetApp.Dimension.ROWS);
  }

  return "Deleted";
}

/**
 * Adds data to the first empty cell in the specific column
 */
function addDropdownItem(type, val1, val2) {
  const map = getDropdownMapping();
  let colIdx;
  
  if (type === 'party') colIdx = map.partyCol;
  else if (type === 'vendor') colIdx = map.vendorCol;
  else if (type === 'contractor') colIdx = map.contractorCol;
  else if (type === 'location') colIdx = map.locationCol;
  else if (type === 'mode') colIdx = map.modeCol;
  
  const colData = map.sheet.getRange(1, colIdx, map.sheet.getMaxRows()).getValues();
  let lastRowInCol = 0;
  for (let i = colData.length - 1; i >= 0; i--) {
    if (colData[i][0] !== "" && colData[i][0] !== null) {
      lastRowInCol = i + 1;
      break;
    }
  }
  
  const targetRow = lastRowInCol + 1;
  const existingValues = colData.map(r => r[0].toString().toLowerCase());
  if (existingValues.includes(val1.toString().toLowerCase())) {
    return "Error: This name already exists!";
  }

  if (type === 'party') {
    map.sheet.getRange(targetRow, map.partyCol).setValue(val1);
  } else if (type === 'vendor') {
    map.sheet.getRange(targetRow, map.vendorCol).setValue(val1);
    map.sheet.getRange(targetRow, map.phoneCol).setValue(val2);
  } else if (type === 'contractor') {
    map.sheet.getRange(targetRow, map.contractorCol).setValue(val1);
    map.sheet.getRange(targetRow, map.wageCol).setValue(val2);
  } else if (type === 'location'){
     map.sheet.getRange(targetRow, map.locationCol).setValue(val1);
  } else if (type === 'mode'){
     map.sheet.getRange(targetRow, map.modeCol).setValue(val1);
  } 
    
  return "Success";
}

// 5. Updated to handle Contractor Inline Update
function updateDropdownItem(rowIdx, type, val1, val2) {
  const map = getDropdownMapping();
  if (type === 'party') {
    map.sheet.getRange(rowIdx, map.partyCol).setValue(val1);
  } else if (type === 'vendor') {
    map.sheet.getRange(rowIdx, map.vendorCol).setValue(val1);
    map.sheet.getRange(rowIdx, map.phoneCol).setValue(val2);
  } else if (type === 'contractor') {
    map.sheet.getRange(rowIdx, map.contractorCol).setValue(val1);
    map.sheet.getRange(rowIdx, map.wageCol).setValue(val2);
  } else if (type === 'location') {
    map.sheet.getRange(rowIdx, map.locationCol).setValue(val1);
  } else if (type === 'mode') {
    map.sheet.getRange(rowIdx, map.modeCol).setValue(val1);
  }

  return "Updated";
}

/**
 * BATCH SAVE & UPDATE
 * Handles saving multiple rows for a single Trip ID and merges Freight cells.
 */
function saveEntry(batchArray, existingTripId, userEmail) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Final sheet') || ss.getSheets().find(s => s.getName().trim().toLowerCase() === 'final sheet');

  const timestamp = new Date(); // Current Time
  
  // 1. Map Headers (Handles spaces and case-sensitivity)
  const headerRow = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const cleanHeaders = headerRow.map(h => h.toString().trim().toUpperCase());
  
  const tripIdCol = cleanHeaders.indexOf('TRIP ID') + 1;
  const freightCol = cleanHeaders.indexOf('FREIGHT AMOUNT') + 1;
  const serialCol = 1; // NO. column (index 1)

  if (tripIdCol === 0 || freightCol === 0) {
    throw new Error("Critical Columns missing: 'Trip ID' or 'FREIGHT AMOUNT' not found.");
  }

  // 2. If Editing: Remove existing rows of this trip first
  if (existingTripId) {
    const fullData = sheet.getDataRange().getValues();
    // Delete from bottom up to maintain correct indices
    for (let i = fullData.length - 1; i >= 1; i--) {
      if (fullData[i][tripIdCol - 1] && fullData[i][tripIdCol - 1].toString() === existingTripId.toString()) {
        sheet.deleteRow(i + 1);
      }
    }
  }

  // 3. Determine the Trip ID to use
  let currentTripId = existingTripId;
  if (!currentTripId) {
    const lastRow = sheet.getLastRow();
    let maxTripNum = 0;
    if (lastRow > 1) {
      const tripIds = sheet.getRange(2, tripIdCol, lastRow - 1, 1).getValues().flat();
      tripIds.forEach(id => {
        const num = parseInt(id.toString().replace("T-", ""));
        if (!isNaN(num) && num > maxTripNum) maxTripNum = num;
      });
    }
    currentTripId = "T-" + (maxTripNum + 1);
  }

  // LOGGING:
  const actionType = existingTripId ? "EDIT_TRIP" : "ADD_TRIP";
  logActivity(userEmail, actionType, existingTripId || "New Trip", batchArray);

  // 4. Determine starting Serial Number 

  let maxIdNum = 0;
  const lastRowAfterDel = sheet.getLastRow();
  if (lastRowAfterDel > 1) {
    const ids = sheet.getRange(2, serialCol, lastRowAfterDel - 1, 1).getValues().flat();
    
    ids.forEach(id => {
      // Remove "SR-" if it exists in old records, otherwise just parse the number
      const cleanId = id.toString().replace("SR-", "");
      const num = parseInt(cleanId);
      if (!isNaN(num) && num > maxIdNum) maxIdNum = num;
    });
  }

  // 5. Build the Data Rows (Trip ID is now index 0, NO. is removed)
  const finalRows = batchArray.map((obj, i) => [
    currentTripId,               // Column A: Trip ID
    obj.date,                    // Column B: DATE
    obj.refNo,                   // Column C: REF NO
    obj.partyName,               // Column D: PARTY NAME
    obj.from || "Indore",        // Column E: FROM
    obj.toLocation,              // Column F: TO LOCATION
    obj.carton,                  // Column G: CARTON
    obj.vendor,                  // Column H: TRANSPORTER
    obj.vehicleNo,               // Column I: VEHICLE NO.
    obj.vendorN,                 // Column J: PHONE
    obj.freight,                 // Column K: FREIGHT AMOUNT
    obj.contractor,              // Column L: CONTRACTOR
    obj.hamalli,                 // Column M: HAMALLI
    obj.remark,                  // Column N: REMARK
    userEmail.toLowerCase(),      // Column O: ADDED BY
    timestamp                    // Column P: TIMESTAMP
  ]);

  // 6. Write to Sheet
  const writeStartRow = sheet.getLastRow() + 1;
   sheet.getRange(writeStartRow, 1, finalRows.length, 16).setValues(finalRows);
  // sheet.getRange(writeStartRow, 1, finalRows.length, finalRows[0].length).setValues(finalRows);

  // 7. Merge and Style Freight Cells
  const freightRange = sheet.getRange(writeStartRow, freightCol, finalRows.length, 1);
  if (finalRows.length > 1) {
    freightRange.breakApart(); // Clear any existing merges in the target range
    freightRange.merge();
  }
  
  // Apply visual style (Orange background for the freight block)
  freightRange.setBackground("#FF9900"); 
  freightRange.setVerticalAlignment("middle");
  freightRange.setHorizontalAlignment("center");

  return "Trip " + currentTripId + " saved successfully!";
}

// 2. Updated Delete function to Archive data first
function deleteTripRows(tripId, userEmail) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = getUserRole(userEmail);
  if (user !== 'Admin') throw new Error("Permission Denied: Only Admins can delete data.");

  const sheet = ss.getSheetByName('Final sheet');
  const archiveSheet = ss.getSheetByName('Archive');
  const data = sheet.getDataRange().getValues();
  const tripIdIdx = data[0].indexOf('Trip ID');

  const rowsToArchive = [];

  // Identify rows to move
  for (let i = 1; i < data.length; i++) {
    if (data[i][tripIdIdx] === tripId) {
      rowsToArchive.push(data[i]);
    }
  }

  if (rowsToArchive.length > 0) {
    // Append to Archive sheet
    archiveSheet.getRange(archiveSheet.getLastRow() + 1, 1, rowsToArchive.length, rowsToArchive[0].length).setValues(rowsToArchive);
    
    // Delete from Final sheet (Bottom-up)
    for (let i = data.length - 1; i >= 1; i--) {
      if (data[i][tripIdIdx] === tripId) {
        sheet.deleteRow(i + 1);
      }
    }
  }
  
  logActivity(userEmail, "DELETE_TRIP_ARCHIVED", tripId, {status: "moved_to_archive"});
  return "Trip " + tripId + " moved to Archive.";
}

function getTripData(tripId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // Check Final Sheet first, then Archive sheet
  const sheets = [ss.getSheetByName('Final sheet'), ss.getSheetByName('Archive')];
  
  for (let sheet of sheets) {
    if (!sheet) continue;
    const values = sheet.getDataRange().getValues();
    const headers = values[0];
    const tripIdIdx = headers.indexOf('Trip ID');
    
    const rows = values.slice(1)
      .filter(row => row[tripIdIdx] && row[tripIdIdx].toString() === tripId.toString())
      .map(row => row.map(cell => cell instanceof Date ? cell.toISOString().split('T')[0] : cell));
      
    if (rows.length > 0) return { headers: headers, rows: rows };
  }
  return null;
}

/**
 * Calculates current balance for a Trip ID based on Category (Freight or Hamalli)
 */
function getPaymentStatus(tripId, category, entityName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const finalSheet = ss.getSheetByName('Final sheet') || ss.getSheets().find(s => s.getName().trim().toLowerCase() === 'final sheet');
  const ledgerSheet = ss.getSheetByName('Ledger');
  
  const finalData = finalSheet.getDataRange().getValues();
  const fHeaders = finalData[0].map(h => h.toString().trim().toUpperCase());
  const fTripIdx = fHeaders.indexOf('TRIP ID');
  const fFreightIdx = fHeaders.indexOf('FREIGHT AMOUNT');
  const fHamalliIdx = fHeaders.indexOf('HAMALLI');
  const fVendorIdx = fHeaders.indexOf('TRANSPORTER');
  const fContractorIdx = fHeaders.indexOf('CONTRACTOR');
  const fRefIdx = fHeaders.indexOf('REF NO');
  
  let targetTotal = 0;
  let refNo = "";

  // 1. Calculate Liability for this specific Entity in this Trip
  finalData.slice(1).forEach(row => {
    if (row[fTripIdx].toString() === tripId.toString()) {
      if (category === "Freight" && row[fVendorIdx] === entityName) {
        targetTotal = parseFloat(row[fFreightIdx]) || 0;
        refNo = row[fRefIdx];
      } else if (category === "Hamalli" && row[fContractorIdx] === entityName) {
        targetTotal += parseFloat(row[fHamalliIdx]) || 0;
        refNo = row[fRefIdx];
      }
    }
  });

  // 2. Calculate Payments from Ledger for this specific Entity + Trip + Category
  let totalPaid = 0;
  if (ledgerSheet && ledgerSheet.getLastRow() > 1) {
    const lData = ledgerSheet.getDataRange().getValues();
    const lHeaders = lData[0].map(h => h.toString().trim().toUpperCase());
    const lTripIdx = lHeaders.indexOf('TRIP ID');
    const lCatIdx = lHeaders.indexOf('CATEGORY');
    const lPaidIdx = lHeaders.indexOf('PAID AMOUNT');
    const lEntityIdx = lHeaders.indexOf('VENDOR NAME');

    lData.slice(1).forEach(row => {
      if (row[lTripIdx].toString() === tripId.toString() && 
          row[lCatIdx].toString().toLowerCase() === category.toLowerCase() &&
          row[lEntityIdx].toString() === entityName) {
        totalPaid += parseFloat(row[lPaidIdx]) || 0;
      }
    });
  }

  return {
    tripId: tripId,
    category: category,
    vendor: entityName,
    refNo: refNo,
    totalAmount: targetTotal,
    paidSoFar: totalPaid,
    balance: targetTotal - totalPaid
  };
}

/**
 * Generates a Tally-style detailed ledger with Opening Balance and Running Transactions
 */
function getEntityLedger(type, nameFilter, startDate, endDate) {
  let response = {
    openingBalance: 0,
    openingByParty: {},
    transactions: []
  };
  const addOpening = (t, n, amt) => {
    response.openingBalance += amt;
    const k = t + '|' + n;
    response.openingByParty[k] = (response.openingByParty[k] || 0) + amt;
  };

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const finalSheet = ss.getSheetByName('Final sheet') || ss.getSheets().find(s => s.getName().trim().toLowerCase() === 'final sheet');
    const ledgerSheet = ss.getSheetByName('Ledger');
    
    if (!finalSheet) return response;

    const fData = finalSheet.getDataRange().getValues();
    const fHeaders = fData[0].map(h => h.toString().trim().toUpperCase());
    const lData = (ledgerSheet && ledgerSheet.getLastRow() > 1) ? ledgerSheet.getDataRange().getValues() : [];
    const lHeaders = lData.length > 0 ? lData[0].map(h => h.toString().trim().toUpperCase()) : [];

    const fDateIdx = fHeaders.indexOf('DATE');
    const fVendorIdx = fHeaders.indexOf('TRANSPORTER');
    const fContractorIdx = fHeaders.indexOf('CONTRACTOR');
    const fFreightIdx = fHeaders.indexOf('FREIGHT AMOUNT');
    const fHamalliIdx = fHeaders.indexOf('HAMALLI');
    const fTripIdIdx = fHeaders.indexOf('TRIP ID');
    const fRefIdx = fHeaders.indexOf('REF NO');

    const lDateIdx = lHeaders.indexOf('PAYMENT DATE');
    const lEntityIdx = lHeaders.indexOf('VENDOR NAME');
    const lPaidIdx = lHeaders.indexOf('PAID AMOUNT');
    const lCatIdx = lHeaders.indexOf('CATEGORY');

    // NORMALIZE FILTER DATES (Start of day for start, End of day for end)
    const start = startDate ? new Date(startDate) : new Date();
    start.setHours(0, 0, 0, 0);
    const end = endDate ? new Date(endDate) : new Date();
    end.setHours(23, 59, 59, 999);

    // 1. Process Final Sheet (Debits)
    fData.slice(1).forEach(row => {
      if (!row[fDateIdx]) return;
      const rowDate = new Date(row[fDateIdx]);
      const vName = (row[fVendorIdx] || "").toString().trim();
      const cName = (row[fContractorIdx] || "").toString().trim();

      // Transporter
      if (type === 'ALL' || type === 'Transporter') {
        const freight = parseFloat(row[fFreightIdx]) || 0;
        if (freight > 0 && (!nameFilter || vName.toLowerCase().includes(nameFilter.toLowerCase()))) {
          if (rowDate < start) {
            addOpening('Transporter', vName, freight);
          } else if (rowDate <= end) {
            response.transactions.push({
              rawDate: rowDate,
              date: Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "dd/MM/yyyy"),
              name: vName,
              type: 'Transporter',
              src: 'trip',
              tripId: row[fTripIdIdx],
              desc: "Trip: " + row[fTripIdIdx] + " | Ref: " + row[fRefIdx],
              debit: freight,
              credit: 0
            });
          }
        }
      }

      // Contractor
      if (type === 'ALL' || type === 'Contractor') {
        const hamalli = parseFloat(row[fHamalliIdx]) || 0;
        if (hamalli > 0 && (!nameFilter || cName.toLowerCase().includes(nameFilter.toLowerCase()))) {
          if (rowDate < start) {
            addOpening('Contractor', cName, hamalli);
          } else if (rowDate <= end) {
            response.transactions.push({
              rawDate: rowDate,
              date: Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "dd/MM/yyyy"),
              name: cName,
              type: 'Contractor',
              src: 'trip',
              tripId: row[fTripIdIdx],
              desc: "Trip: " + row[fTripIdIdx] + " | Hamalli",
              debit: hamalli,
              credit: 0
            });
          }
        }
      }
    });

    // 2. Process Ledger Sheet (Credits)
    if (lData.length > 1) {
      lData.slice(1).forEach((row, li) => {
        if (!row[lDateIdx]) return;
        const rowDate = new Date(row[lDateIdx]);
        const entName = (row[lEntityIdx] || "").toString().trim();
        const paidAmt = parseFloat(row[lPaidIdx]) || 0;
        const category = (row[lCatIdx] || "").toString().trim();
        const entType = (category.toLowerCase() === "freight") ? "Transporter" : "Contractor";

        if ((type === 'ALL' || type === entType) && (!nameFilter || entName.toLowerCase().includes(nameFilter.toLowerCase())) && paidAmt > 0) {
          if (rowDate < start) {
            addOpening(entType, entName, -paidAmt);
          } else if (rowDate <= end) {
            response.transactions.push({
              rawDate: rowDate,
              date: Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "dd/MM/yyyy"),
              name: entName,
              type: entType,
              src: 'pay',
              ledgerRow: li + 2,
              tripId: row[lHeaders.indexOf('TRIP ID')] || "",
              refNo: row[lHeaders.indexOf('REF NO')] || "",
              isoDate: Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "yyyy-MM-dd"),
              amount: paidAmt,
              mode: row[lHeaders.indexOf('PAYMENT MODE')] || "",
              txId: row[lHeaders.indexOf('TRANSACTION ID')] || "",
              remarks: row[lHeaders.indexOf('REMARKS')] || "",
              desc: "Payment - " + (row[lHeaders.indexOf('PAYMENT MODE')] || "N/A"),
              debit: 0,
              credit: paidAmt
            });
          }
        }
      });
    }

    // Sort by actual Date object, then remove it
    response.transactions.sort((a, b) => a.rawDate.getTime() - b.rawDate.getTime());
    response.transactions.forEach(t => delete t.rawDate);

    return response;
  } catch (e) {
    return response;
  }
}

function sanitizeDataForLedger(data) {
  return data.map(item => {
    if (item.date instanceof Date) item.date = item.date.toISOString().split('T')[0];
    return item;
  });
}

/**
 * Saves payment entry to the Ledger sheet
 */
function savePayment(p) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Ledger');
  // Matches your structure: Payment Date, Trip ID, Ref No, Vendor Name, Category, Total Amount, Paid Amount, Balance, Payment Mode, Transaction ID, Remarks
  sheet.appendRow([
    p.date,         // 0
    p.tripId,       // 1
    p.refNo,        // 2
    p.vendor,       // 3 (Vendor or Contractor Name)
    p.category,     // 4 (Freight or Hamalli)
    p.total,        // 5
    p.amountPaid,   // 6
    p.newBalance,   // 7
    p.mode,         // 8
    p.txId,         // 9
    p.remarks       // 10
  ]);
  return "Payment of " + p.amountPaid + " recorded for " + p.tripId;
}

/**
 * Updates an existing payment row in the Ledger sheet (edited from the party-wise ledger)
 */
function updatePayment(rowNum, p) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Ledger');
  if (!sheet || rowNum < 2 || rowNum > sheet.getLastRow()) throw new Error('Payment row not found');
  const amt = parseFloat(p.amount);
  if (isNaN(amt) || amt <= 0) throw new Error('Invalid amount');
  sheet.getRange(rowNum, 1).setValue(p.date);   // Payment Date
  sheet.getRange(rowNum, 6, 1, 2).setValues([[amt, amt]]); // Total Amount, Paid Amount
  sheet.getRange(rowNum, 9, 1, 3).setValues([[p.mode, p.txId, p.remarks]]); // Mode, Txn ID, Remarks
  return 'Payment updated';
}

/**
 * Calculates the TOTAL balance for an entity (Transporter or Contractor) 
 * across the entire system.
 */
function getGlobalPendingBalance(type, name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const finalSheet = ss.getSheetByName('Final sheet') || ss.getSheets().find(s => s.getName().trim().toLowerCase() === 'final sheet');
  const ledgerSheet = ss.getSheetByName('Ledger');
  
  const fData = finalSheet.getDataRange().getValues();
  const fHeaders = fData[0].map(h => h.toString().trim().toUpperCase());
  
  // Indices
  const fVendorIdx = fHeaders.indexOf('TRANSPORTER');
  const fContractorIdx = fHeaders.indexOf('CONTRACTOR');
  const fFreightIdx = fHeaders.indexOf('FREIGHT AMOUNT');
  const fHamalliIdx = fHeaders.indexOf('HAMALLI');

  let totalDue = 0;

  // 1. Calculate Total Liability from Final Sheet
  fData.slice(1).forEach(row => {
    if (type === 'Transporter' && row[fVendorIdx] === name) {
      totalDue += (parseFloat(row[fFreightIdx]) || 0);
    } else if (type === 'Contractor' && row[fContractorIdx] === name) {
      totalDue += (parseFloat(row[fHamalliIdx]) || 0);
    }
  });

  // 2. Calculate Total Paid from Ledger
  let totalPaid = 0;
  if (ledgerSheet && ledgerSheet.getLastRow() > 1) {
    const lData = ledgerSheet.getDataRange().getValues();
    const lHeaders = lData[0].map(h => h.toString().trim().toUpperCase());
    const lPaidIdx = lHeaders.indexOf('PAID AMOUNT');
    const lEntityIdx = lHeaders.indexOf('VENDOR NAME');
    const lCatIdx = lHeaders.indexOf('CATEGORY');

    lData.slice(1).forEach(row => {
      // For transporters, we look for 'Freight' payments. For contractors, 'Hamalli'.
      const categoryMatch = (type === 'Transporter') ? "freight" : "hamalli";
      if (row[lEntityIdx] === name && row[lCatIdx].toString().toLowerCase() === categoryMatch) {
        totalPaid += (parseFloat(row[lPaidIdx]) || 0);
      }
    });
  }

  return {
    name: name,
    type: type,
    totalDue: totalDue,
    totalPaid: totalPaid,
    balance: totalDue - totalPaid
  };
}


/**
 * Fetches data from the Archive sheet
 */
function getArchiveData(userEmail) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Archive');
    const userSheet = ss.getSheetByName('Users');
    
    if (!sheet || !userEmail) return { headers: [], data: [] };

    // Get User Role
    let role = 'Doer'; 
    if (userSheet) {
      const userData = userSheet.getDataRange().getValues();
      for (let i = 1; i < userData.length; i++) {
        if (userData[i][0].toString().toLowerCase() === userEmail.toLowerCase()) {
          role = userData[i][3].toString().trim().toLowerCase();
          break;
        }
      }
    }

    let values = sheet.getDataRange().getValues();
    if (values.length <= 1) return { headers: values[0] || [], data: [] };

    const headers = values[0];
    const addedByIdx = headers.map(h => h.toString().trim().toUpperCase()).indexOf('ADDED BY');
    let dataRows = values.slice(1);

    // Filter by user if not admin
    if (role !== 'admin' && addedByIdx !== -1) {
      dataRows = dataRows.filter(row => 
        row[addedByIdx] && row[addedByIdx].toString().toLowerCase() === userEmail.toLowerCase()
      );
    }

    dataRows.reverse(); // Show newest archived first

    return {
      headers: headers,
      data: sanitizeData([headers, ...dataRows]).slice(1)
    };
  } catch (e) {
    return { headers: [], data: [] };
  }
}

/**
 * Fetches dynamic Payment Modes from the PaymentMode sheet
 */
function getPaymentModes() {
  try {
    const map = getDropdownMapping();
    const data = map.sheet.getRange(2, map.modeCol, map.sheet.getLastRow()).getValues();
    return data.flat().filter(cell => cell !== "" && cell !== null);
  } catch (e) {
    return ["Cash", "Bank Transfer", "UPI"]; // Fallback
  }
}
function testLogin() {
  const r = validateLogin("shreyans.gang@gmail.com", "qwert1234");
  Logger.log(JSON.stringify(r));

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
  const data = sheet.getDataRange().getValues();
  data.forEach((row, i) => Logger.log(i + " | [" + row[0] + "] | [" + row[2] + "]"));
}