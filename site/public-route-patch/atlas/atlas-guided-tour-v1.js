(()=>{
  const root=document.querySelector('[data-atlas-tour]');
  if(!root)return;
  const steps=[
    {id:'root-system',title:'1 · Root system',description:'Start below ground. Fine roots and root hairs acquire water and mineral ions while root respiration and the rhizosphere shape uptake capacity.',question:'Which measurement best confirms the root zone itself rather than assuming room conditions?',options:['Root-zone temperature','Room wall color','Cultivar name'],answer:0},
    {id:'stem-vascular',title:'2 · Stem & vascular transport',description:'Move upward through the structural stem. Xylem carries water and dissolved ions while phloem redistributes assimilates among sources and sinks.',question:'Which tissue primarily conducts water upward through the plant?',options:['Xylem','Stigma','Trichome gland head'],answer:0},
    {id:'nodes-branching',title:'3 · Nodes, meristems & branching',description:'Nodes position leaves, branches, and axillary buds. Architecture reflects genetics, light distribution, developmental signaling, and recent training.',question:'What should be recorded before assigning a single cause to internode changes?',options:['Stage and light context','Only the strain name','Only one node'],answer:0},
    {id:'leaf-module',title:'4 · Leaf system',description:'Leaves connect light capture, carbon fixation, gas exchange, transpiration, and vascular delivery. Tissue age and canopy position change how symptoms should be interpreted.',question:'A visible leaf pattern should first be treated as…',options:['Evidence requiring context','Proof of one deficiency','A cultivar identifier'],answer:0},
    {id:'flower-anatomy',title:'5 · Flower anatomy',description:'Female inflorescences contain many individual flowers, bracts, sugar leaves, stigmas, and resinous surfaces that change through maturation.',question:'Which structure closely surrounds female reproductive tissues and is often resinous?',options:['Bract','Root cap','Cotyledon'],answer:0},
    {id:'trichomes-resin',title:'6 · Glandular trichomes',description:'Capitate-stalked trichomes contain secretory cells and a gland head where specialized metabolites accumulate. Their abundance and chemistry vary with tissue, stage, genetics, and environment.',question:'Does trichome appearance alone prove a specific terpene percentage?',options:['No — analytical measurement is required','Yes — appearance fixes chemistry','Yes — cultivar name is enough'],answer:0}
  ];
  const find = name => root.querySelector(`[data-tour-${name}]`);
  const [copy, stepBox, title, description, question, options, feedback, progress, start, prev, next, end] =
    ['copy', 'step', 'title', 'description', 'question', 'options', 'feedback', 'progress', 'start', 'prev', 'next', 'end'].map(find);
  if (![copy, stepBox, title, description, question, options, feedback, progress, start, prev, next, end].every(Boolean)) return;

  // Let keyboard and screen reader users land on the newly revealed step,
  // not on a hidden control or at the top of the page.
  progress.setAttribute('role', 'status');
  const progressBar = document.createElement('div');
  progressBar.className = 'atlas-tour-progressbar';
  progressBar.setAttribute('aria-hidden', 'true');
  progressBar.innerHTML = '<span></span>';
  progress.after(progressBar);
  const progressFill = progressBar.firstElementChild;
  title.tabIndex = -1;
  title.setAttribute('role', 'heading');
  title.setAttribute('aria-level', '4');

  const introduction = copy.textContent;
  const startLabel = start.getAttribute('aria-label');
  const choices = new Map();
  let index = -1;

  function showAnswer(step, buttons, chosen) {
    for (const [choice, button] of buttons.entries()) {
      const selected = choice === chosen;
      button.setAttribute('aria-pressed', String(selected));
      button.dataset.state = chosen === undefined ? ''
        : choice === step.answer ? 'correct' : selected ? 'incorrect' : '';
    }
    feedback.textContent = chosen === undefined ? ''
      : chosen === step.answer ? `Correct. ${step.description}`
      : 'Not quite. Review the focused structure and try again.';
  }

  function render(moveFocus = false, completed = false) {
    const active = index >= 0 && index < steps.length;
    stepBox.hidden = prev.hidden = next.hidden = end.hidden = !active;
    start.hidden = copy.hidden = active;

    if (!active) {
      progress.textContent = completed ? 'Tour complete' : `${steps.length} stops`;
      progressFill.style.width = completed ? '100%' : '0%';
      copy.textContent = completed ? 'Tour complete. You can explore a plant system or start the tour again.' : introduction;
      if (completed) start.setAttribute('aria-label', 'Start tour again (tour complete)');
      else if (startLabel === null) start.removeAttribute('aria-label');
      else start.setAttribute('aria-label', startLabel);
      options.replaceChildren();
      feedback.textContent = '';
      if (moveFocus) start.focus();
      return;
    }

    const step = steps[index];
    progress.textContent = `Stop ${index + 1} of ${steps.length}`;
    progressFill.style.width = `${((index + 1) / steps.length) * 100}%`;
    title.textContent = step.title;
    description.textContent = step.description;
    question.textContent = step.question;
    prev.disabled = index === 0;
    next.textContent = index === steps.length - 1 ? 'Finish' : 'Next';
    const buttons = step.options.map((label, choice) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-tour-answer', String(choice));
      button.textContent = label;
      button.addEventListener('click', () => {
        if (steps[index] !== step) return;
        choices.set(step.id, choice);
        showAnswer(step, buttons, choice);
      });
      return button;
    });
    options.replaceChildren(...buttons);
    showAnswer(step, buttons, choices.get(step.id));
    window.dispatchEvent(new CustomEvent('plant-atlas:focus', { detail: { id: step.id } }));
    if (moveFocus) title.focus();
  }

  start.addEventListener('click', () => {
    choices.clear();
    index = 0;
    render(true);
  });
  prev.addEventListener('click', () => {
    if (index > 0) {
      index--;
      render(true);
    }
  });
  next.addEventListener('click', () => {
    if (index < 0) return;
    const completed = index === steps.length - 1;
    index = completed ? -1 : index + 1;
    render(true, completed);
  });
  end.addEventListener('click', () => {
    index = -1;
    render(true);
  });
  render();
})();
