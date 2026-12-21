export function depositErrorMessage(error: unknown): string {
  const value = error && typeof error === "object" ? error as { message?: unknown; code?: unknown; details?: unknown } : null;
  const message = [value?.message, value?.details, value?.code, typeof error === "string" ? error : null]
    .filter((part): part is string | number => typeof part === "string" || typeof part === "number")
    .join(" ");

  if (/exceeds available balance/i.test(message)) return "Số tiền phân bổ vượt quá số dư cọc còn khả dụng.";
  if (/cannot be less than allocated/i.test(message)) return "Tổng tiền cọc sau khi trừ đã hoàn không được thấp hơn số tiền cọc đã phân bổ.";
  if (/PGRST205|42P01|schema cache|(customer_deposits|deposit_allocations).*(not found|does not exist)/i.test(message)) return "Chưa khởi tạo bảng tiền cọc trên Supabase (chưa chạy migration 0009_deposit_wallet_ledger.sql).";
  if (/does not match/i.test(message)) return "Khách hàng hoặc công trình của phiếu không khớp với khoản cọc.";
  if (/without a customer/i.test(message)) return "Không thể phân bổ cọc cho phiếu chưa có khách hàng.";
  if (/forbidden/i.test(message)) return "Bạn không có quyền thực hiện thao tác tiền cọc này.";
  if (/23503|foreign[ -]key|referenced/i.test(message)) return "Không thể xóa khoản cọc đã được phân bổ cho phiếu. Hãy hủy phân bổ trên phiếu trước.";
  return message || "Không thể cập nhật thông tin tiền cọc. Vui lòng thử lại.";
}
