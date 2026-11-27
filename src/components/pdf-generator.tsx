import { PDFDocument, StandardFonts, rgb, PDFFont } from "pdf-lib";
import { formatCurrency, Currency } from "@/lib/currencyUtils";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/error-utils";
import { companyData as mockCompanyData } from "@/modules/quotations/mockData";
import { SettingsApi } from "@/modules/settings/api";
import { QUOTATIONS, QuotationItems } from "@/modules/quotations/types";
import { userApi } from "@/modules/users/api";

const getSvgAsPngBytes = (url: string): Promise<ArrayBuffer> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = async () => {
      const canvas = document.createElement("canvas");
      const scale = 2; // High resolution
      canvas.width = img.naturalWidth * scale;
      canvas.height = img.naturalHeight * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Failed to get canvas context"));
        return;
      }
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight);

      canvas.toBlob(async (blob) => {
        if (blob) {
          resolve(await blob.arrayBuffer());
        } else {
          reject(new Error("Failed to convert canvas to blob"));
        }
      }, "image/png");
    };
    img.onerror = () => reject(new Error("Failed to load SVG"));
    img.src = url;
  });
};

// Helper: Convert Hex to RGB (0-1 range)
const hexToRgb = (hex: string) => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? rgb(
        parseInt(result[1], 16) / 255,
        parseInt(result[2], 16) / 255,
        parseInt(result[3], 16) / 255
      )
    : rgb(0, 0, 0);
};

// Standard PDF fonts only cover WinAnsi characters; anything else (Sinhala, Tamil, emoji)
// would make pdf-lib throw and abort the whole PDF, so print it as "?" instead
const toPrintableText = (text: string, font: PDFFont): string =>
  Array.from(text.replace(/\t/g, "    "))
    .map((ch) => {
      if (ch === "\n") return ch;
      try {
        font.encodeText(ch);
        return ch;
      } catch {
        return "?";
      }
    })
    .join("");

// Start of text wrapping helper
const wrapText = (
  text: string,
  width: number,
  font: PDFFont,
  fontSize: number
): string[] => {
  // Normalize newlines and split into paragraphs
  const paragraphs = toPrintableText(text.replace(/\r/g, ""), font).split("\n");
  const result: string[] = [];

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      // Empty line
      result.push("");
      continue;
    }
    const words = paragraph.split(" ");
    let line = "";

    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + " ";
      const testWidth = font.widthOfTextAtSize(testLine, fontSize);
      if (testWidth > width && n > 0) {
        result.push(line);
        line = words[n] + " ";
      } else {
        line = testLine;
      }
    }
    result.push(line);
  }
  return result;
};

/**
 * Company details, terms and the quotation's bank account from Settings: the account chosen on
 * the quotation, or the default one when none was chosen or it has been removed. Falls back to
 * the built-in details if Settings can't be reached, so a quotation can always be printed.
 */
async function loadPrintDetails(bankAccountId?: number | null) {
  const [companyResult, banksResult] = await Promise.allSettled([
    SettingsApi.getCompany(),
    // Retired accounts too, so an older quotation still prints the account it was saved with
    SettingsApi.getBankAccounts(true),
  ]);
  const saved = companyResult.status === "fulfilled" ? companyResult.value.data : null;
  const fallbackBank = {
    account_number: mockCompanyData.bankDetails.accountNumber,
    bank_name: mockCompanyData.bankDetails.bankName,
    branch: mockCompanyData.bankDetails.branchName,
    account_holder_name: mockCompanyData.bankDetails.accountName,
    swift_code: "",
  };

  let account_details: typeof fallbackBank | null = fallbackBank;
  if (banksResult.status === "fulfilled") {
    const banks = banksResult.value.data ?? [];
    const bank =
      banks.find((b) => b.id === bankAccountId) ??
      banks.find((b) => b.is_default && b.is_active) ??
      banks.find((b) => b.is_active);
    account_details = bank
      ? {
          account_number: bank.account_number,
          bank_name: bank.bank_name,
          branch: bank.branch_name ?? "",
          account_holder_name: bank.account_name,
          swift_code: bank.swift_code ?? "",
        }
      : null;
  }

  return {
    company_logo: "/images/madhawee_logo.svg",
    company_address: saved ? saved.company_address : mockCompanyData.address,
    company_email: saved ? saved.company_email : "",
    company_website: saved ? saved.company_website : mockCompanyData.website,
    company_phone: saved ? saved.company_phone : mockCompanyData.tel,
    vat_registration_number: saved?.vat_registration_number ?? "",
    payment_terms: saved ? saved.quotation_terms : mockCompanyData.terms,
    account_details,
  };
}

export const generateQuotationPDF = async (
  data: QUOTATIONS & { items: QuotationItems[] }
) => {
  try {
    const pdfDoc = await PDFDocument.create();
    const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    // A4 Dimensions: 595.28 x 841.89 points
    const page = pdfDoc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();

    const colors = {
      primary: hexToRgb("#223F7A"),
      tableBody: hexToRgb("#EAECF2"), // Light gray/blue for body
      text: rgb(0, 0, 0),
      white: rgb(1, 1, 1),
      pill: hexToRgb("#AEB2BA"), // account manager label
    };

    // pdf-lib's default coordinate system has (0,0) at the bottom left.
    // So "Top" is `height`.
    // Let's implement a top-down cursor helper.

    const margin = 30;
    let yPosition = height - margin;

    // Move "Down" by subtracting from yPosition
    const moveDown = (amount: number) => {
      yPosition -= amount;
    };

    // Check for page break
    const checkPageBreak = (neededSpace: number) => {
      if (yPosition - neededSpace < margin) {
        const newPage = pdfDoc.addPage([595.28, 841.89]);
        yPosition = height - margin;
        return newPage;
      }
      return pdfDoc.getPages()[pdfDoc.getPageCount() - 1]; // Return current page
    };

    const companyData = await loadPrintDetails(data.bank_account_id);
    const bankDetails = data.bank_details ?? "NONE";

    const currency = (data.currency || "LKR") as Currency;

    let currentPage = page;

    // --- LOGO ---
    if (companyData.company_logo) {
      try {
        const imageBytes = await getSvgAsPngBytes(companyData.company_logo);
        // Embed the generated PNG
        const image = await pdfDoc.embedPng(imageBytes);
        const logoDims = image.scaleToFit(280, 180);

        currentPage.drawImage(image, {
          x: margin - 15,
          y: yPosition - logoDims.height,
          width: logoDims.width,
          height: logoDims.height,
        });

        moveDown(logoDims.height + 15);
      } catch (e) {
        console.error("Error embedding logo", e);
        moveDown(20);
      }
    } else {
      moveDown(20);
    }

    // --- COMPANY ADDRESS ---
    const fontSizeSmall = 11;
    if (companyData.company_address) {
      const addressLines = wrapText(
        companyData.company_address,
        250,
        helvetica,
        fontSizeSmall
      );
      addressLines.forEach((line) => {
        currentPage.drawText(line.trim(), {
          x: margin,
          y: yPosition,
          size: fontSizeSmall,
          font: helvetica,
          color: colors.text,
        });
        moveDown(12);
      });
    }

    // --- CONTACT INFO ---
    const contactText = [
      companyData.company_email,
      companyData.company_website,
      companyData.company_phone,
    ]
      .filter(Boolean)
      .join(" | ");

    const headerLines = [
      ...(contactText ? wrapText(contactText, width - margin * 2, helvetica, fontSizeSmall) : []),
      ...(companyData.vat_registration_number ? [`VAT Reg. No: ${companyData.vat_registration_number}`] : []),
    ];
    headerLines.forEach((line) => {
      currentPage.drawText(line.trim(), {
        x: margin,
        y: yPosition,
        size: fontSizeSmall,
        font: helvetica,
        color: colors.text,
      });
      moveDown(12);
    });

    moveDown(40);

    // --- TITLE & INFO COLUMNS ---
    // Align QUOTATION with TO
    const leftColX = margin;
    const rightColX = 350;

    // Store Y before writing columns
    const sectionTopY = yPosition;

    // LEFT: QUOTATION Title + Details
    const titleSize = 18;
    currentPage.drawText("QUOTATION", {
      x: leftColX,
      y: sectionTopY,
      size: titleSize,
      font: helvetica,
      color: colors.primary,
    });

    let leftY = sectionTopY - 30; // Start details below title
    const labelSize = 10;
    const infoLineHeight = 15;

    const formattedDate = (dateStr?: string) => {
      if (!dateStr) return "N/A";
      return new Date(dateStr).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    };

    const leftSpacing = 22;
    currentPage.drawText(`Quote No : ${data.quote_id}`, {
      x: leftColX,
      y: leftY,
      size: labelSize,
      font: helveticaBold,
    });
    leftY -= leftSpacing;
    currentPage.drawText(`Date : ${formattedDate(data.created_on)}`, {
      x: leftColX,
      y: leftY,
      size: labelSize,
      font: helvetica,
    });
    leftY -= leftSpacing;
    const validity = data.validity_period;
    if (validity) {
      currentPage.drawText(`Validity Period : ${validity} Days`, {
        x: leftColX,
        y: leftY,
        size: labelSize,
        font: helvetica,
      });
      leftY -= leftSpacing;
    }

    if (data.delivery_days) {
      currentPage.drawText(`Delivery Days : ${data.delivery_days} Days`, {
        x: leftColX,
        y: leftY,
        size: labelSize,
        font: helvetica,
      });
      leftY -= leftSpacing;
    }
    if (data.marketing_person) {
      let marketingPhone = data.marketing_person_phone ?? "";
      if (!marketingPhone && data.marketing_person) {
        try {
          const userRes = await userApi.getAll();
          const found = userRes.data?.users?.find(
            (u: { name: string; phone?: string }) => u.name === data.marketing_person
          );
          if (found?.phone) {
            marketingPhone = found.phone;
          }
        } catch {
          // ignore fallback error
        }
      }

      // Grey rounded label: name in bold, mobile beside it, white text
      const name = toPrintableText(data.marketing_person.trim(), helveticaBold);
      const contact = marketingPhone
        ? toPrintableText(`M: ${marketingPhone.trim()}`, helvetica)
        : "";
      const size = 9;
      const nameW = helveticaBold.widthOfTextAtSize(name, size);
      const contactW = contact ? helvetica.widthOfTextAtSize(contact, size) + 6 : 0;
      const pillW = Math.min(nameW + contactW + 24, width / 2 - leftColX - 20);
      const pillH = 20;
      const r = 5;
      const pillTop = leftY + 13.5; // text keeps the same baseline as the lines above
      // pdf-lib has no rounded rectangle; the SVG path hangs down from (x, y)
      currentPage.drawSvgPath(
        `M ${r} 0 H ${pillW - r} Q ${pillW} 0 ${pillW} ${r} V ${pillH - r} ` +
          `Q ${pillW} ${pillH} ${pillW - r} ${pillH} H ${r} Q 0 ${pillH} 0 ${pillH - r} ` +
          `V ${r} Q 0 0 ${r} 0 Z`,
        { x: leftColX, y: pillTop, color: colors.pill }
      );
      currentPage.drawText(name, {
        x: leftColX + 12,
        y: leftY,
        size,
        font: helveticaBold,
        color: colors.white,
      });
      if (contact) {
        currentPage.drawText(contact, {
          x: leftColX + 12 + nameW + 6,
          y: leftY,
          size,
          font: helvetica,
          color: colors.white,
        });
      }
      leftY -= leftSpacing;
    }

    // RIGHT: TO + Customer Details
    let rightY = sectionTopY;

    // data.customer might be ID or name depending on usage. Assuming Name based on previous code.
    const customerName = data.company_name || "";
    // Wrapped to the same 215pt column as the address so long names don't run off the page
    wrapText(`TO : ${customerName}`, 215, helveticaBold, labelSize).forEach((line, i) => {
      if (i > 0) rightY -= infoLineHeight;
      currentPage.drawText(line.trim(), {
        x: rightColX,
        y: rightY,
        size: labelSize,
        font: helveticaBold,
      });
    });
    rightY -= leftSpacing;

    // Customer Detail
    if (data.contact_person) {
      wrapText(data.contact_person, 215, helvetica, labelSize).forEach((line) => {
        currentPage.drawText(line.trim(), {
          x: rightColX,
          y: rightY,
          size: labelSize,
          font: helvetica,
        });
        rightY -= infoLineHeight;
      });
    }

    if (data.customer_address) {
      const addressLines = wrapText(
        data.customer_address,
        215,
        helvetica,
        labelSize
      );
      addressLines.forEach((line) => {
        currentPage.drawText(line.trim(), {
          x: rightColX,
          y: rightY,
          size: labelSize,
          font: helvetica,
        });
        rightY -= infoLineHeight;
      });
    }

    if (data.customer_phone) {
      currentPage.drawText(toPrintableText(data.customer_phone, helvetica), {
        x: rightColX,
        y: rightY,
        size: labelSize,
        font: helvetica,
      });
      rightY -= infoLineHeight;
    }

    if (data.customer_email) {
      currentPage.drawText(toPrintableText(data.customer_email, helvetica), {
        x: rightColX,
        y: rightY,
        size: labelSize,
        font: helvetica,
      });
      rightY -= infoLineHeight;
    }

    // Sync Y
    yPosition = Math.min(leftY, rightY) - 20;

    // --- TABLE GENERATION ---
    // Columns: #, Product, Qty, Price, Total, VAT, Total(Inc)
    // tax_type_id mapping: 0: VAT, 1: TIEP, 2: NONE
    const isTaxNone = Number(data?.tax_type_id) === 2;

    let colWidths = [30, 175, 50, 80, 80, 60, 80];
    let colAlign: ("center" | "left" | "right")[] = [
      "center",
      "left",
      "center",
      "center",
      "center",
      "center",
      "center",
    ];
    let headers = [
      "#",
      "Product",
      "Qty",
      `Unit Price` + "\n" + `(${currency})`,
      `Total` + "\n" + "(EX)",
      `VAT` + "\n" + "(18%)",
      `Total` + "\n" + "(incl.)",
    ];

    if (isTaxNone) {
      // Remove Total(EX) and VAT(18%) columns if tax is None
      colWidths = [30, 245, 60, 100, 120];
      colAlign = ["center", "left", "center", "center", "center"];
      headers = [
        "#",
        "Product",
        "Qty",
        `Unit Price` + "\n" + `(${currency})`,
        `Total` + "\n" + "(Inc)",
      ];
    }

    const tableX = margin;
    const rowHeightBuffer = 10;
    const tableHeaderHeight = 35;

    // Draw Header
    currentPage = checkPageBreak(tableHeaderHeight);
    currentPage.drawRectangle({
      x: tableX,
      y: yPosition - tableHeaderHeight,
      width: colWidths.reduce((a, b) => a + b, 0),
      height: tableHeaderHeight,
      color: colors.primary,
    });

    let currentX = tableX;
    headers.forEach((header, i) => {
      const width = colWidths[i];
      const lines = header.split("\n");
      let startY =
        yPosition - tableHeaderHeight / 2 + (lines.length > 1 ? 4 : -3);

      lines.forEach((line) => {
        const textWidth = helveticaBold.widthOfTextAtSize(line, 9);
        let textX = currentX + 5;
        if (colAlign[i] === "center")
          textX = currentX + width / 2 - textWidth / 2;
        else if (colAlign[i] === "right")
          textX = currentX + width - textWidth - 5;

        currentPage.drawText(line, {
          x: textX,
          y: startY,
          size: 9,
          font: helveticaBold,
          color: colors.white,
        });
        startY -= 10;
      });
      currentX += width;
    });

    moveDown(tableHeaderHeight);

    // Draw Rows
    const items = data.items || [];
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const qty = Number(p.item_qty);
      const rate = Number(p.item_unit_price);
      const itemTotal = qty * rate;
      // tax_type_id mapping: 0: VAT, 1: TIEP, 2: NONE
      const vatAmount =
        data?.tax_type_id === 0 || data?.tax_type_id === 1
          ? itemTotal * 0.18
          : 0;
      // If API returns IDs, we need logic. For now, assuming tax logic based on previous string check isn't directly compatible without lookup.
      // However, usually detailed items might have tax info.
      // Let's stick to simple logic or 0 if unknown, or maybe 18% if tax_type suggests.
      // The user didn't specify strict tax logic for PDF update, just structure.
      // Previous code: `data?.taxType === "vat"`. Interface: `tax_type_id: number`.
      // I'll leave a TODO or assumption.
      // Actually, let's just calculate total based on itemTotal + VAT (if applicable).
      // For safety, I'll calculate standard 18% if tax_type_id is defined and > 0? Or just use what we have.
      // Reverting to basic calculation for display purposes.
      // If `tax_type_id` implies VAT, we add it. Let's assume `tax_type_id` 1 is VAT.

      const totalWithVat = itemTotal + vatAmount;

      let rowData = [
        (i + 1).toString(),
        p.item_description || p.item_category || "-",
        qty.toString(),
        formatCurrency(rate, currency),
        formatCurrency(itemTotal, currency),
        formatCurrency(vatAmount, currency),
        formatCurrency(totalWithVat, currency),
      ];

      if (isTaxNone) {
        rowData = [
          (i + 1).toString(),
          p.item_description || p.item_category || "-",
          qty.toString(),
          formatCurrency(rate, currency),
          formatCurrency(totalWithVat, currency),
        ];
      }

      const productLines = wrapText(
        rowData[1],
        colWidths[1] - 10,
        helvetica,
        9
      );
      const rowHeight = Math.max(
        20,
        productLines.length * 12 + rowHeightBuffer
      );

      currentPage = checkPageBreak(rowHeight);

      // Draw Background
      currentPage.drawRectangle({
        x: tableX,
        y: yPosition - rowHeight,
        width: colWidths.reduce((a, b) => a + b, 0),
        height: rowHeight,
        color: colors.tableBody,
      });

      // Draw Cells
      let cellX = tableX;
      rowData.forEach((text, colIndex) => {
        const width = colWidths[colIndex];

        if (colIndex === 1) {
          let lineY = yPosition - 12;
          productLines.forEach((line) => {
            const lineText = line.trim();
            currentPage.drawText(lineText, {
              x: cellX + 5,
              y: lineY,
              size: 9,
              font: helvetica,
              color: colors.text,
            });
            lineY -= 12;
          });
        } else {
          const textWidth = helvetica.widthOfTextAtSize(text, 9);
          let textX = cellX + 5;
          if (colAlign[colIndex] === "center")
            textX = cellX + width / 2 - textWidth / 2;
          else if (colAlign[colIndex] === "right")
            textX = cellX + width - textWidth - 5;

          currentPage.drawText(text, {
            x: textX,
            y: yPosition - rowHeight / 2 - 3,
            size: 9,
            font: helvetica,
            color: colors.text,
          });
        }
        cellX += width;
      });

      moveDown(rowHeight + 2);
      yPosition += 2;
    }

    // --- SUMMARY SECTION ---
    moveDown(20);
    const summaryWidth = 200;
    const summaryX = width - margin - summaryWidth;
    const valueX = width - margin;
    const summaryFontSize = 10;

    const subtotalVal = parseFloat(data.sub_total || "0");
    const netTotalVal = parseFloat(data.net_total || "0");
    const taxAmount = netTotalVal - subtotalVal;

    const totalDiscount = (data.items || []).reduce(
      (acc: number, item: QuotationItems) =>
        acc +
        parseFloat(item.item_qty || "0") *
          parseFloat(item.item_unit_discount || "0"),
      0
    );

    const summaryLines = isTaxNone
      ? [
          { label: "Subtotal :", value: formatCurrency(subtotalVal, currency) },
          { label: "No. of Items :", value: data.no_of_items || "0" },
          {
            label: "TOTAL :",
            value: formatCurrency(netTotalVal, currency),
            highlight: true,
          },
        ]
      : [
          { label: "Subtotal :", value: formatCurrency(subtotalVal, currency) },
          { label: `Tax (18%) :`, value: formatCurrency(taxAmount, currency) },
          {
            label: "Discount :",
            value: formatCurrency(totalDiscount, currency),
          },
          {
            label: "TOTAL :",
            value: formatCurrency(netTotalVal, currency),
            highlight: true,
          },
        ];

    summaryLines.forEach((line) => {
      currentPage = checkPageBreak(25);

      // Removed highlight background as requested

      currentPage.drawText(line.label, {
        x: summaryX,
        y: yPosition - 10,
        size: line.highlight ? summaryFontSize + 2 : summaryFontSize,
        font: line.highlight ? helveticaBold : helvetica,
        color: colors.text,
      });

      const currentFont = line.highlight ? helveticaBold : helvetica;
      const currentSize = line.highlight
        ? summaryFontSize + 2
        : summaryFontSize;
      const textWidth = currentFont.widthOfTextAtSize(line.value, currentSize);

      currentPage.drawText(line.value, {
        x: valueX - textWidth,
        y: yPosition - 10,
        size: currentSize,
        font: currentFont,
        color: colors.text,
      });

      moveDown(25);
    });

    moveDown(20);

    // --- NOTES ---
    const notes = (data.notes || "").trim();
    if (notes) {
      currentPage = checkPageBreak(50);
      currentPage.drawText("Notes", {
        x: margin,
        y: yPosition,
        size: 12,
        font: helveticaBold,
        color: colors.primary,
      });
      moveDown(15);

      const noteLines = wrapText(
        toPrintableText(notes, helvetica),
        width - margin * 2,
        helvetica,
        9
      );
      noteLines.forEach((line) => {
        currentPage = checkPageBreak(12);
        currentPage.drawText(line.trim(), {
          x: margin,
          y: yPosition,
          size: 9,
          font: helvetica,
          color: colors.text,
        });
        moveDown(12);
      });

      moveDown(15);
    }

    // --- TERMS & CONDITIONS ---
    if (companyData.payment_terms) {
      currentPage = checkPageBreak(50);
      currentPage.drawText("Terms and Conditions", {
        x: margin,
        y: yPosition,
        size: 12,
        font: helveticaBold,
        color: colors.primary,
      });
      moveDown(15);

      const termsText = companyData.payment_terms;
      const lines = termsText
        .split("\n")
        .filter((l: string) => l.trim().length > 0);

      lines.forEach((line: string, index: number) => {
        const match = line.match(/^(\d+[\.\)])\s*(.+)/);
        const prefix = match ? match[1] : `${index + 1}.`;
        const body = match ? match[2] : line.trim();

        const fullPrefix = `${prefix} `;
        const prefixWidth = Math.max(
          helvetica.widthOfTextAtSize(fullPrefix, 9),
          20
        );
        const indentX = margin + prefixWidth;
        const availableWidth = width - margin - indentX;
        const bodyLines = wrapText(body, availableWidth, helvetica, 9);

        const requiredHeight = bodyLines.length * 12;
        currentPage = checkPageBreak(requiredHeight);

        currentPage.drawText(fullPrefix, {
          x: margin,
          y: yPosition,
          size: 9,
          font: helvetica,
          color: colors.text,
        });

        bodyLines.forEach((bLine, i) => {
          if (i > 0) moveDown(12);
          currentPage.drawText(bLine.trim(), {
            x: indentX,
            y: yPosition,
            size: 9,
            font: helvetica,
            color: colors.text,
          });
        });

        moveDown(12);
        moveDown(5);
      });
    }

    moveDown(10);

    // --- ACCOUNT DETAILS ---
    if (bankDetails !== "NONE" && companyData.account_details) {
      currentPage = checkPageBreak(100);
      currentPage.drawText("Account Details", {
        x: margin,
        y: yPosition,
        size: 12,
        font: helveticaBold,
        color: colors.primary,
      });
      moveDown(15);

      const details = [
        {
          label: "Account Number",
          // Some quotations go out without the account number
          val: bankDetails === "HIDE_NUMBER" ? "" : companyData.account_details.account_number,
        },
        { label: "Bank Name", val: companyData.account_details.bank_name },
        { label: "Branch Name", val: companyData.account_details.branch },
        {
          label: "Account Holder Name",
          val: companyData.account_details.account_holder_name,
        },
        { label: "SWIFT Code", val: companyData.account_details.swift_code },
      ];

      details.forEach((det) => {
        if (det.val) {
          currentPage = checkPageBreak(12);
          currentPage.drawText(toPrintableText(`${det.label}: ${det.val}`, helvetica), {
            x: margin,
            y: yPosition,
            size: 9,
            font: helvetica,
            color: colors.text,
          });
          moveDown(12);
        }
      });
    }

    // Serialize and save
    const pdfBytes = await pdfDoc.save();
    const blob = new Blob([pdfBytes as any], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${
      customerName ? customerName : data.quote_id || "quotation"
    }.pdf`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error("Error generating PDF:", error);
    toast.error(
      getErrorMessage(
        error,
        "Failed to generate PDF. Please check the console for details."
      )
    );
  }
};
