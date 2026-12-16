const envQrBaseUrl = (
  import.meta as unknown as { env?: { VITE_QR_BASE_URL?: string } }
).env?.VITE_QR_BASE_URL;

export const QR_BASE_URL: string =
  envQrBaseUrl || 'https://domino-muf7.onrender.com/';
