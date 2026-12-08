/**
 * The setup question as form markup (a string; every value is escaped here). The question text names
 * the control: a choice is a radio group named by a visible legend, and a free answer is an input
 * named by a label (WCAG 1.3.1, 4.1.2). `esc` is the caller's escape function (the shared-ui one); the module imports nothing and defines none.
 */
export const promptFormHtml = (prompt, esc) => `<form class="decision-card" data-action="answer-prompt">
  <p class="eyebrow">${esc(prompt.moduleTitle)}</p>
  ${prompt.kind === 'choice'
    ? `<fieldset class="choice-list"><legend><h2>${esc(prompt.label)}</h2></legend>${(prompt.options || []).map((option) => `<label><input required type="radio" name="answer" value="${esc(option.value)}" />${esc(option.label)}</label>`).join('')}</fieldset>`
    : `<h2 id="prompt-label">${esc(prompt.label)}</h2><input required name="answer" aria-labelledby="prompt-label" placeholder="${esc(prompt.placeholder || '')}" autofocus />`}
  <button type="submit">Continue</button>
</form>`
