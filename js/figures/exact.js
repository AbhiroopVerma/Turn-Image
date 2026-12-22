/** Three pixels, three places: a case where no swap of two helps. */

const CHOICES = {
  now: {
    places: [0, 1, 2],
    text: '5 + 5 + 5 = 15. This is where the fast method might be sitting.',
  },
  swap: {
    places: [1, 0, 2],
    text: '3 + 8 + 5 = 16. Worse. Every other swap of two also makes 16, so the fast method stops here.',
  },
  rotate: {
    places: [1, 2, 0],
    text: '3 + 3 + 3 = 9. All three had to move at once. Exact finds moves like this.',
  },
};

export function exact(root) {
  const rows = root.querySelectorAll('tbody tr');
  const note = root.querySelector('[role="status"]');
  const show = (choice) => {
    const { places, text } = CHOICES[choice];
    rows.forEach((row, pixel) =>
      row.querySelectorAll('td').forEach((cell, place) =>
        cell.classList.toggle('is-chosen', places[pixel] === place)));
    note.textContent = text;
  };
  root.addEventListener('change', (event) => show(event.target.value));
  show(root.querySelector('input:checked').value);
}
