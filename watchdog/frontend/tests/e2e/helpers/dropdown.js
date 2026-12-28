// Picks a value in the app's own dropdown (DropdownSelect).
export async function chooseOption(trigger, value) {
    await trigger.click();
    await trigger.page().locator(`[role="option"][data-value="${value}"]`).click();
}
