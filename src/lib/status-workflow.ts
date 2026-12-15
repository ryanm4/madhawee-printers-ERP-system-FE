import { QuotationStatus } from "@/config/enum";

export const getNextQuotationStatus = (currentStatus: string): QuotationStatus | null => {
    const statusOrder = [
        QuotationStatus.CREATED,
        QuotationStatus.ACCEPTED
    ];
    // Note: REJECTED is a terminal state that doesn't fit a simple linear "next" flow usually, 
    // but maybe we can just allow moving to Completed?
    // Or maybe we treat REJECTED as an alternative to APPROVED?
    // For a linear flow user request, let's stick to the happy path.

    const currentIndex = statusOrder.indexOf(currentStatus as QuotationStatus);
    if (currentIndex === -1 || currentIndex === statusOrder.length - 1) {
        return null;
    }
    return statusOrder[currentIndex + 1];
};
