export function assessImageQuality(imageData) {
  const { data, width, height } = imageData;
  if (!width || !height || data.length !== width * height * 4) {
    return { passed: false, issue: 'invalid' };
  }

  const grayscale = new Float32Array(width * height);
  let dark = 0;
  let glare = 0;
  for (let pixel = 0, index = 0; pixel < grayscale.length; pixel += 1, index += 4) {
    const luminance = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
    grayscale[pixel] = luminance;
    if (luminance < 35) dark += 1;
    if (luminance > 245) glare += 1;
  }

  let laplacianSum = 0;
  let laplacianSquareSum = 0;
  let samples = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const value =
        grayscale[index - width] +
        grayscale[index - 1] +
        grayscale[index + 1] +
        grayscale[index + width] -
        4 * grayscale[index];
      laplacianSum += value;
      laplacianSquareSum += value * value;
      samples += 1;
    }
  }
  const variance = samples ? laplacianSquareSum / samples - (laplacianSum / samples) ** 2 : 0;
  const darkRatio = dark / grayscale.length;
  const glareRatio = glare / grayscale.length;

  if (variance < 20) return { passed: false, issue: 'blur' };
  if (darkRatio > 0.6) return { passed: false, issue: 'dark' };
  if (glareRatio > 0.35) return { passed: false, issue: 'glare' };
  return { passed: true, issue: null };
}
