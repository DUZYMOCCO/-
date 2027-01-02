/**
 * 朧京立志伝 — 工房ハブ入口モジュール
 */
import { loadCss } from '../../common/js/load-css.js';
import { OboroApp } from './ui.js?v=61';

let activeApp = null;

export default {
  async prepare() {
    await loadCss('./oboro-risshi/css/oboro-risshi.css?v=36');
  },

  init(container, onBackToHub) {
    if (activeApp) {
      activeApp.dispose();
      activeApp = null;
    }
    activeApp = new OboroApp(container, () => {
      activeApp = null;
      onBackToHub?.();
    });
  },
};
