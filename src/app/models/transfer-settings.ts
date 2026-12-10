export interface TransferAccountData {
    holder: string;
    bank: string;
    cbu: string;
    alias: string;
    whatsapp: string;
}

export interface TransferSettings extends TransferAccountData {
    configured: boolean;
    updatedAt: string | null;
}
