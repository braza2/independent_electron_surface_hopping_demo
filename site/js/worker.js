import { runTrajectory } from './simulation.js';

self.onmessage = ({ data }) => {
  const { settings, count } = data;
  try {
    if (!count) {
      const trajectory = runTrajectory(settings, {
        sampleEvery: 20,
        progress: value => self.postMessage({ type: 'trajectory-progress', value }),
      });
      self.postMessage({ type: 'trajectory', trajectory });
      return;
    }
    if (![4, 8, 16, 24].includes(count)) throw new RangeError('Choose a supported ensemble size.');
    const summaries = [];
    for (let i = 0; i < count; i++) {
      const seed = ((settings.seed - 1 + i) % 4294967295) + 1;
      const { summary } = runTrajectory({ ...settings, seed }, {
        record: false,
        progress: value => self.postMessage({ type: 'ensemble-progress', completed: i, time: value.time }),
      });
      summaries.push(summary);
      self.postMessage({ type: 'ensemble-trial', summaries });
    }
    self.postMessage({ type: 'ensemble', summaries });
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
