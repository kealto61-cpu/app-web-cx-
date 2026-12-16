(() => {
  const $ = id => document.getElementById("qxNursing" + id);
  const trigger = $("Open"), dialog = $("Dialog"), template = $("Template");
  const copy = $("Copy"), status = $("Status"), picker = $("Select");
  const manage = $("Manage"), form = $("Form"), save = $("Save"), saveStatus = $("SaveStatus");
  const endpoint = "/api/nursing-note-templates";
  const builtIn = {id: "", title: "Nota asistencial general", text: template.value};
  let opening = 0, templates = [builtIn];
  const current = id => dialog.open && opening === id;

  function showTemplates(selection = "") {
    picker.replaceChildren(...templates.map(note => {
      const option = document.createElement("option");
      option.value = note.id;
      option.textContent = note.title;
      return option;
    }));
    picker.value = templates.some(note => note.id === selection) ? selection : "";
    showSelected();
  }

  function showSelected() {
    template.value = (templates.find(note => note.id === picker.value) || builtIn).text;
    status.textContent = "";
  }

  picker.addEventListener("change", showSelected);
  trigger.addEventListener("click", async () => {
    if (dialog.open) return;
    const id = ++opening;
    manage.hidden = true;
    manage.open = false;
    form.reset();
    save.disabled = false;
    saveStatus.textContent = "";
    templates = [builtIn];
    showTemplates();
    dialog.showModal();
    copy.focus();
    try {
      const result = await api(endpoint);
      if (!current(id)) return;
      templates = [builtIn, ...result.templates];
      showTemplates();
      manage.hidden = !result.canCreate;
    } catch {
      if (current(id)) status.textContent = "No se pudieron cargar las plantillas de la sede. La plantilla general sigue disponible.";
    }
  });

  copy.addEventListener("click", async () => {
    const id = opening;
    status.textContent = "";
    try {
      await navigator.clipboard.writeText(template.value);
      if (current(id)) status.textContent = "Plantilla copiada.";
    } catch {
      if (!current(id)) return;
      template.focus();
      template.select();
      status.textContent = "Texto seleccionado. Usa Copiar en tu dispositivo.";
    }
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (manage.hidden || save.disabled) return;
    const id = opening;
    const title = $("TitleInput").value.trim();
    const text = $("TextInput").value.trim();
    if (!title || !text) {
      saveStatus.textContent = "Completa el título y el texto.";
      return;
    }
    save.disabled = true;
    saveStatus.textContent = "Guardando…";
    try {
      const result = await api(endpoint, {method:"POST", body:JSON.stringify({title,text})});
      if (!current(id)) return;
      templates.push(result.template);
      showTemplates(result.template.id);
      form.reset();
      saveStatus.textContent = "Plantilla guardada.";
    } catch (error) {
      if (current(id)) saveStatus.textContent = error.message || "No se pudo guardar la plantilla.";
    } finally {
      if (current(id)) save.disabled = false;
    }
  });
})();
