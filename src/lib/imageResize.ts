export interface PreparedMealImage {
  base64Data: string;
  mimeType: string;
  previewUrl: string;
}

const MAX_DIMENSION = 1024;
const JPEG_QUALITY = 0.82;

/**
 * Resizes and compresses a user-selected meal photo on the client canvas so
 * large mobile camera photos upload quickly and stay well under Gemini's 7MB limit.
 */
export async function prepareMealImage(file: File): Promise<PreparedMealImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("이미지 파일만 업로드할 수 있어요.");
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("이미지를 읽는 중 오류가 발생했어요."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("이미지 형식을 불러올 수 없어요."));
    el.src = dataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    if (width >= height) {
      height = Math.round((height * MAX_DIMENSION) / width);
      width = MAX_DIMENSION;
    } else {
      width = Math.round((width * MAX_DIMENSION) / height);
      height = MAX_DIMENSION;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const base64Fallback = dataUrl.split(",")[1] || "";
    return {
      base64Data: base64Fallback,
      mimeType: file.type || "image/jpeg",
      previewUrl: dataUrl
    };
  }

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const compressedUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  const base64Data = compressedUrl.split(",")[1] || "";

  return {
    base64Data,
    mimeType: "image/jpeg",
    previewUrl: compressedUrl
  };
}
