// VITTA's user actions and start-up. main.js starts the app. Each tab's view lives in its own module
// (view-*.js); ui.js holds what they share.
import { formatDateDisplay, formatDateISO } from './dates.js';
import { loadState, persistState, state, STORAGE_KEY } from './state.js';
import { ensureWeeklyPlan } from './menu.js';
import { pullServerState, setupServerSync } from './server-sync.js';
import { saveState, setViews, showExternalChanges, showPendingChanges, showServerStatus, showToast, switchTab } from './ui.js';
import { addCustomHabit, adjustWater, clearSelectedDayMeals, deleteCustomHabit, goToToday, registerUpcomingMeal, removeMealItem, renderDashboard, repeatPreviousDayFoods, setupDiary, setWaterGlasses, shiftSelectedDate, toggleDiaryDay, toggleFavoriteFromDiary, toggleHabit, toggleSkippedMeal } from './view-diary.js';
import { applyMultiplier, changeDbFoodUnit, clearSelectedFood, closeFoodModal, confirmAddCustomFood, confirmAddDbFood, openDiaryEntryEditor, openFoodModal, registerDiaryShortcut, removeDiaryShortcutFavorite, renderFoodSearch, resetEditedPortion, scaleEditedFood, selectDbFood, setModalMode, updateSelectedFoodPreview } from './view-food-dialog.js';
import { addActiveRecipeToDiary, applySelectedDayToDiary, closeMealTimesEditor, closeRecipeModal, openHabitualBreakfast, openReadySideEditor, openRecipeModal, printWeeklyPlan, regenerateWeeklyMenu, renderMenuTab, renderReadyCatalog, restoreSuggestedSides, saveMealTimes, saveReadySides, selectWeekDay, setDietStyle, setMealPin, setMenuMode, setupMenu, setWeeklyView, showDayDetail, swapSingleMeal, toggleMealTimesEditor, toggleSideGrams, useReadyMeal } from './view-menu.js';
import { changeShoppingPeople, clearCheckedShopping, confirmPantryCarryover, copyShoppingList, downloadShoppingList, findCartPrices, openShoppingList, pickShoppingProduct, removeCustomShop, saveCartPrices, setupShopping, showWeeklySpending, submitCustomShoppingItem, submitPantryQuantity, submitShoppingBudget, submitWeeklySpending, toggleShopItem, updateShoppingPrice } from './view-shopping.js';
import { addWeightEntry, clearAdjustedTarget, deleteWeightEntry, downloadDailyBackup, exportBackupJSON, importBackupJSON, refreshDailyBackups, renderProgressTab, resetDemoData, restoreDailyBackup, saveWeightGoal, setProgressPeriod, setupProgress, showBarTooltip, startFromScratch, useAdjustedTarget } from './view-progress.js';
import { previewProfileCalculations, renderProfileForm, saveProfile, startReminders, toggleCustomMacrosBox, toggleReminder } from './view-profile.js';

/* --------------------------------------------------------------- Actions */

// The page has no inline handlers (the Content-Security-Policy forbids them). Elements name their
// action in data attributes, one per event type, and read their arguments from other data attributes:
//   <button data-action="openFoodModal" data-meal="cena">   <form data-submit="saveProfile">
//   <input data-input="renderFoodSearch">                   <select data-change="renderReadyCatalog">
// Each handler receives the element that declared the action and the event.
const day = element => Number(element.dataset.day);

export const ACTIONS = {
  click: {
    downloadDailyBackup,
    restoreDailyBackup,
    retrySave: saveState,
    toggleDiaryDay,
    addActiveRecipeToDiary,
    addDiaryShortcut: el => registerDiaryShortcut(Number(el.dataset.index)),
    adjustWater: el => adjustWater(Number(el.dataset.delta)),
    applyMultiplier: el => applyMultiplier(Number(el.dataset.multiplier)),
    applySelectedDayToDiary,
    clearAdjustedTarget,
    clearCheckedShopping,
    clearSelectedDayMeals,
    clearSelectedFood,
    closeDialog: el => el.closest('dialog').close(),
    closeFoodModal,
    closeMealTimesEditor,
    closeRecipeModal,
    confirmAddDbFood,
    confirmPantryCarryover,
    copyShoppingList,
    deleteCustomHabit: el => deleteCustomHabit(el.dataset.habit),
    deleteWeightEntry: el => deleteWeightEntry(Number(el.dataset.index)),
    downloadShoppingList: el => downloadShoppingList(el, el.dataset.format),
    editDiaryEntry: el => openDiaryEntryEditor(el.dataset.meal, Number(el.dataset.index)),
    exportBackupJSON,
    goToToday,
    openFoodModal: el => openFoodModal(el.dataset.meal),
    openHabitualBreakfast,
    openReadySideEditor: el => openReadySideEditor(day(el), el.dataset.meal),
    openRecipeModal: el => openRecipeModal(day(el), el.dataset.meal),
    openShoppingList,
    pickShoppingProduct: el => pickShoppingProduct(el.dataset.key),
    printWeeklyPlan,
    regenerateWeeklyMenu,
    registerUpcomingMeal,
    repeatYesterday: repeatPreviousDayFoods,
    removeCustomShop: el => removeCustomShop(el.dataset.id),
    removeDiaryShortcutFavorite: el => removeDiaryShortcutFavorite(Number(el.dataset.index)),
    removeMealItem: el => removeMealItem(el.dataset.meal, Number(el.dataset.index)),
    resetDemoData,
    restoreSuggestedSides,
    selectDbFood: el => selectDbFood(el.dataset.food),
    selectWeekDay: el => selectWeekDay(day(el)),
    setDietStyle: el => setDietStyle(el.dataset.style),
    setMenuMode: el => setMenuMode(el.dataset.menuMode),
    setMealPin: el => setMealPin(day(el), el.dataset.meal),
    setModalMode: el => setModalMode(el.dataset.mode),
    setWaterGlasses: el => setWaterGlasses(Number(el.dataset.glasses)),
    setWeeklyView: el => setWeeklyView(el.dataset.view),
    shiftSelectedDate: el => shiftSelectedDate(Number(el.dataset.delta)),
    showBarTooltip,
    showDayDetail: el => showDayDetail(day(el)),
    startFromScratch,
    swapSingleMeal: el => swapSingleMeal(day(el), el.dataset.meal),
    switchTab: el => switchTab(el.dataset.tab),
    toggleHabit: el => toggleHabit(el.dataset.habit),
    toggleDiaryFavorite: el => toggleFavoriteFromDiary(el.dataset.meal, Number(el.dataset.index)),
    toggleMealTimesEditor,
    toggleShopItem: el => toggleShopItem(el.dataset.key),
    toggleSkippedMeal: el => toggleSkippedMeal(el.dataset.meal),
    useAdjustedTarget,
    useReadyMeal: el => useReadyMeal(el.dataset.recipe, el.dataset.meal)
  },
  input: {
    clearValidity: (form, event) => event.target.setCustomValidity(''),
    previewProfileCalculations,
    renderFoodSearch,
    resetEditedPortion,
    scaleEditedFood,
    renderReadyCatalog,
    updateSelectedFoodPreview
  },
  change: {
    setProgressPeriod,
    changeDbFoodUnit,
    changeShoppingPeople,
    importBackupJSON,
    renderReadyCatalog,
    resetEditedPortion,
    selectWeekDayFromList: select => selectWeekDay(Number(select.value)),
    showWeeklySpending,
    toggleCustomMacrosBox,
    toggleReminder,
    toggleSideGrams,
    updateShoppingPrice
  },
  // Forms are never sent anywhere: the dispatcher cancels the submission before calling the handler.
  submit: {
    saveWeightGoal,
    addCustomHabit,
    addWeightEntry,
    confirmAddCustomFood,
    findCartPrices,
    saveCartPrices,
    saveMealTimes,
    saveProfile,
    saveReadySides,
    submitCustomShoppingItem,
    submitPantryQuantity,
    submitShoppingBudget,
    submitWeeklySpending
  },
  hover: {
    showBarTooltip
  }
};

const ACTION_ATTRIBUTES = { click: 'action', input: 'input', change: 'change', submit: 'submit', mouseover: 'hover' };

function listenForActions() {
  for (const [type, attribute] of Object.entries(ACTION_ATTRIBUTES)) {
    const handlers = ACTIONS[type === 'mouseover' ? 'hover' : type];
    document.addEventListener(type, event => {
      const element = event.target.closest?.(`[data-${attribute}]`);
      if (!element) return;
      const handler = handlers[element.dataset[attribute]];
      if (type === 'submit') event.preventDefault();
      if (handler) handler(element, event);
      else console.error(`Acción desconocida: ${type} ${element.dataset[attribute]}`);
    });
  }
}

/* ------------------------------------------------------------------ Init */

export function init() {
  listenForActions();
  setupDiary();
  setupMenu();
  setupShopping();
  setupProgress();
  setViews({
    dashboard: { render: renderDashboard },
    menu: { render: renderMenuTab },
    progress: { render: renderProgressTab, refresh: refreshDailyBackups },
    profile: { render: renderProfileForm }
  });
  for (const id of ['food-modal', 'recipe-modal']) {
    const dialog = document.getElementById(id);
    // A click on the backdrop lands on the <dialog> itself, outside its panel. The press must also start
    // there: selecting text in the panel and releasing over the backdrop must not close it.
    let pressedOnBackdrop = false;
    dialog.addEventListener('pointerdown', event => { pressedOnBackdrop = event.target === dialog; });
    dialog.addEventListener('click', event => {
      if (pressedOnBackdrop && event.target === dialog) dialog.close();
      pressedOnBackdrop = false;
    });
  }
  window.addEventListener('storage', event => {
    if (event.key === STORAGE_KEY) showExternalChanges();
  });
  for (const eventType of ['focusout', 'close']) document.addEventListener(eventType, showPendingChanges, true);
  const loadWarning = loadState();
  document.getElementById('header-today-label').textContent = formatDateDisplay(formatDateISO(new Date()));
  ensureWeeklyPlan();
  switchTab('dashboard');
  setupServerSync({
    persist: () => {
      const result = persistState();
      return result.ok ? result.snapshot : JSON.stringify(state);
    },
    changed: showExternalChanges,
    status: showServerStatus
  });
  // First what other browsers saved, then this page's own changes.
  void pullServerState();
  saveState();
  const pullWhenVisible = () => { if (document.visibilityState === 'visible') void pullServerState(); };
  window.addEventListener('focus', pullWhenVisible);
  document.addEventListener('visibilitychange', pullWhenVisible);
  setInterval(pullWhenVisible, 60_000);
  startReminders();
  if (loadWarning) showToast(loadWarning);
}
