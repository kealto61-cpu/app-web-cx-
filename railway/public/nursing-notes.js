(() => {
  const trigger = document.getElementById("qxNursingOpen");
  const dialog = document.getElementById("qxNursingDialog");
  const template = document.getElementById("qxNursingTemplate");
  const copy = document.getElementById("qxNursingCopy");
  const status = document.getElementById("qxNursingStatus");
  let opening = 0;

  trigger.addEventListener("click", () => {
    if (dialog.open) return;
    opening++;
    status.textContent = "";
    dialog.showModal();
    copy.focus();
  });

  copy.addEventListener("click", async () => {
    const currentOpening = opening;
    status.textContent = "";
    try {
      await navigator.clipboard.writeText(template.value);
      if (dialog.open && currentOpening === opening) status.textContent = "Plantilla copiada.";
    } catch {
      if (!dialog.open || currentOpening !== opening) return;
      template.focus();
      template.select();
      status.textContent = "Texto seleccionado. Usa Copiar en tu dispositivo.";
    }
  });
})();
