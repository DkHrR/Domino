/**
 * Pure client-side 1080x1080 Share Card PNG generator (Friendly Safety Coach theme).
 * Zero external network requests; runs locally on device canvas.
 */
export interface ShareCardData {
  attackName: string;
  accountsFallen: number;
  accountsTotal: number;
  accountsTakeover: number;
  accountsPartial: number;
  topFixes: string[];
  activeProtectionsCount?: number;
}

export function getShareCardTexts(data: ShareCardData) {
  const cleanAttackName = data.attackName.replace(/hacked|hack|hacker/gi, 'breached');
  const safeCount = Math.max(0, data.accountsTotal - data.accountsFallen);
  const topSteps = data.topFixes.slice(0, 3);
  const protCount = data.activeProtectionsCount ?? 0;
  const protectionsNote =
    protCount > 0
      ? `With ${protCount} ${protCount === 1 ? 'protection' : 'protections'} turned on in this model`
      : null;
  return {
    title: 'Domino: model result',
    subtitle: 'How one weak link can affect connected accounts',
    scenarioLabel: 'Simulated scenario:',
    cleanAttackName,
    protectionsNote,
    reachLabel: 'Reach in this model',
    headlineNumber: data.accountsFallen === 0 ? 'No path found' : `${data.accountsFallen} of ${data.accountsTotal}`,
    headlineSuffix: data.accountsFallen === 0 ? 'in this model' : 'accounts exposed',
    headlineSub:
      data.accountsFallen === 0
        ? 'This does not mean your accounts are safe; fewer accounts are exposed in this model.'
        : 'One exposed recovery key opened paths to connected personal accounts.',
    exposedLabel: 'Exposed',
    exposedSub: 'Password reset path',
    pinLabel: 'PIN is the last barrier',
    pinSub: 'Barrier, not a guarantee',
    notReachedLabel: 'Not reached',
    notReachedSub: 'In this model',
    notReachedCount: safeCount,
    stepsHeading:
      topSteps.length > 0
        ? `Top ${topSteps.length} ${topSteps.length === 1 ? 'step that helps' : 'steps that help'} most`
        : 'Recommended steps',
    stepsEmpty:
      data.accountsTakeover + data.accountsPartial > 0
        ? "• No further steps from this model's list change this result."
        : '• No accounts are reached in this model.',
    topSteps,
    footerBrand: 'Domino · Digital safety coach',
    footerLocal: 'This image was made on your device.',
    footerDisclaimer: 'Model estimate, not a scan of your real accounts',
  };
}

async function generateShareCardBlob(data: ShareCardData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context not available');
  }

  // 1. Warm off-white background
  ctx.fillStyle = '#FAF7F2';
  ctx.fillRect(0, 0, 1080, 1080);

  // Outer card frame
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E6DFD5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(48, 48, 984, 984, 24);
  ctx.fill();
  ctx.stroke();

  const texts = getShareCardTexts(data);

  // 2. Header Title + Domino mark
  ctx.fillStyle = '#0F6E8C';
  ctx.font = 'bold 24px "Fraunces", Georgia, serif';
  ctx.fillText(texts.title, 90, 112);

  ctx.fillStyle = '#4B5568';
  ctx.font = '600 18px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.subtitle, 90, 144);

  // 3. Scenario Pill
  ctx.fillStyle = '#FEF0EE';
  ctx.strokeStyle = '#F2B5AE';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(90, 178, 900, 74, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#9E2118';
  ctx.font = 'bold 16px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.scenarioLabel, 118, 208);

  ctx.fillStyle = '#1B2540';
  ctx.font = 'bold 22px "Fraunces", Georgia, serif';
  ctx.fillText(texts.cleanAttackName, 118, 236);

  if (texts.protectionsNote) {
    ctx.fillStyle = '#4B5568';
    ctx.font = '600 16px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(texts.protectionsNote, 962, 236);
    ctx.textAlign = 'left';
  }

  // 4. Main Headline Card
  ctx.fillStyle = '#FAF7F2';
  ctx.strokeStyle = '#E6DFD5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(90, 276, 900, 200, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#4B5568';
  ctx.font = 'bold 17px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.reachLabel, 124, 316);

  ctx.fillStyle = data.accountsFallen > 0 ? '#9E2118' : '#14633E';
  ctx.font = data.accountsFallen === 0 ? 'bold 46px "Fraunces", Georgia, serif' : 'bold 60px "Fraunces", Georgia, serif';
  ctx.fillText(texts.headlineNumber, 124, 386);
  const textX = 124 + ctx.measureText(texts.headlineNumber).width + 16;

  ctx.fillStyle = '#1B2540';
  ctx.font = data.accountsFallen === 0 ? '700 34px "Nunito", system-ui, sans-serif' : '700 40px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.headlineSuffix, textX, 386);

  ctx.fillStyle = '#4B5568';
  ctx.font = '600 18px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.headlineSub, 124, 436);

  // 5. Three AA Metric Cards
  const cardW = 282;
  const cardH = 114;
  const cardY = 504;

  // Exposed
  ctx.fillStyle = '#FEF0EE';
  ctx.strokeStyle = '#F2B5AE';
  ctx.beginPath();
  ctx.roundRect(90, cardY, cardW, cardH, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#9E2118';
  ctx.font = 'bold 16px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.exposedLabel, 114, cardY + 34);
  ctx.font = 'bold 40px "Fraunces", Georgia, serif';
  ctx.fillText(String(data.accountsTakeover), 114, cardY + 82);
  ctx.fillStyle = '#4B5568';
  ctx.font = '600 14px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.exposedSub, 172, cardY + 78);

  // PIN is the last barrier
  ctx.fillStyle = '#FEF6E6';
  ctx.strokeStyle = '#EDC678';
  ctx.beginPath();
  ctx.roundRect(399, cardY, cardW, cardH, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#7A4B00';
  ctx.font = 'bold 16px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.pinLabel, 423, cardY + 34);
  ctx.font = 'bold 40px "Fraunces", Georgia, serif';
  ctx.fillText(String(data.accountsPartial), 423, cardY + 82);
  ctx.fillStyle = '#4B5568';
  ctx.font = '600 13px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.pinSub, 475, cardY + 78);

  // Not reached
  ctx.fillStyle = '#EAF7F0';
  ctx.strokeStyle = '#9CD9BA';
  ctx.beginPath();
  ctx.roundRect(708, cardY, cardW, cardH, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#14633E';
  ctx.font = 'bold 16px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.notReachedLabel, 732, cardY + 34);
  ctx.font = 'bold 40px "Fraunces", Georgia, serif';
  ctx.fillText(String(texts.notReachedCount), 732, cardY + 82);
  ctx.fillStyle = '#4B5568';
  ctx.font = '600 14px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.notReachedSub, 790, cardY + 78);

  // 6. Top Recommended Actions
  ctx.fillStyle = '#E8F4F8';
  ctx.strokeStyle = '#A8D4E2';
  ctx.beginPath();
  ctx.roundRect(90, 646, 900, 266, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0F6E8C';
  ctx.font = 'bold 19px "Fraunces", Georgia, serif';
  ctx.fillText(texts.stepsHeading, 124, 692);

  if (texts.topSteps.length === 0) {
    ctx.fillStyle = '#1B2540';
    ctx.font = '600 18px "Nunito", system-ui, sans-serif';
    ctx.fillText(texts.stepsEmpty, 124, 744);
  } else {
    texts.topSteps.forEach((fix, i) => {
      ctx.fillStyle = '#0F6E8C';
      ctx.font = 'bold 20px "Nunito", system-ui, sans-serif';
      ctx.fillText(`${i + 1}.`, 124, 748 + i * 52);

      ctx.fillStyle = '#1B2540';
      ctx.font = '600 19px "Nunito", system-ui, sans-serif';
      ctx.fillText(fix.slice(0, 68), 160, 748 + i * 52);
    });
  }

  // 7. Footer & Disclaimer
  ctx.strokeStyle = '#E6DFD5';
  ctx.beginPath();
  ctx.moveTo(90, 940);
  ctx.lineTo(990, 940);
  ctx.stroke();

  ctx.fillStyle = '#1B2540';
  ctx.font = 'bold 16px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.footerBrand, 90, 972);

  ctx.fillStyle = '#4B5568';
  ctx.font = '600 15px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.footerLocal, 90, 998);

  ctx.fillStyle = '#7A4B00';
  ctx.font = 'bold 15px "Nunito", system-ui, sans-serif';
  ctx.fillText(texts.footerDisclaimer, 90, 1022);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to generate PNG blob'));
      }
    }, 'image/png');
  });
}

/**
 * Triggers a browser download of the generated 1080x1080 PNG report.
 */
export async function downloadShareCard(data: ShareCardData, filename = 'domino-safety-report.png') {
  const blob = await generateShareCardBlob(data);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
