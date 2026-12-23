"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fillTemplate = fillTemplate;
exports.toScriptJson = toScriptJson;
/**
 * Fills `{{NAME}}` placeholders in one pass, inserting values literally: "$&" has
 * no special meaning and placeholders inside a value are not expanded.
 */
function fillTemplate(template, values) {
    return template.replace(/{{(\w+)}}/g, (placeholder, name) => values[name] ?? placeholder);
}
/** JSON that is safe inside a script element, where "</script>" would end it. */
function toScriptJson(value) {
    return JSON.stringify(value).replace(/</g, "\\u003c");
}
//# sourceMappingURL=htmlTemplate.js.map