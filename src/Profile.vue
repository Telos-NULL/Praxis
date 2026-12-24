<template>
  <div class="profile"><slot /></div>
</template>
<style>
main.profilePage {
  padding-top: 24px;
  max-width: 900px;
}
.profile h2 {
  font-size: 14px;
  letter-spacing: 0.05em;
  color: var(--muted);
  margin: 22px 4px 9px;
}
.profile section {
  margin: 0;
  padding: 18px 22px;
  border-radius: 18px;
}
.profile h3,
.profile summary,
.profile .setting-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.profile h3 {
  font-size: 17px;
  margin: 0;
}
.profile h3 svg,
.setting-row svg:first-child,
.about-panel svg {
  color: var(--green);
  width: 20px;
}
.profile .theme-tabs {
  margin: 14px 0 6px;
}
.profile .theme-tabs,
.profile .theme-motion {
  max-width: none;
}
.profile .auto-switch:not(.cloud-row label) {
  min-height: 50px;
  justify-content: space-between;
}
.profile .option-switch input {
  order: 1;
  flex: none;
}
.profile .manage {
  margin: 0;
  padding: 0;
}
.profile .manage summary,
.profile .setting-row {
  width: 100%;
  min-height: 52px;
  padding: 10px 12px;
  margin: 0;
  font-size: 15px;
  justify-content: flex-start;
}
.setting-row svg:last-child,
.profile summary::after {
  margin-left: auto;
}
.profile .setting-row + .setting-row {
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.profile .setting-row:hover {
  border-radius: 12px;
}
.profile .data-panel {
  padding-block: 6px;
}
.profile .about-panel summary {
  cursor: pointer;
  font-weight: bold;
  min-height: 44px;
  flex-wrap: wrap;
}
.profile .about-panel .spread {
  align-items: flex-start;
  flex-wrap: wrap;
}
.profile .about-panel p {
  margin: 4px 0;
}
.profile #cloud .spread + p {
  margin: 10px 0;
}
.profile .sync-toggle {
  margin: 0;
}
.profile #cloud .solid.sync-toggle {
  width: auto;
}
.profile .import-ticket {
  color: var(--green);
  margin-left: 6px;
}
.profile #cloud .form {
  display: grid;
  grid-template-columns: 1fr;
  margin-bottom: 14px;
}
.profile #cloud .auth-row {
  margin-top: 6px;
}
.profile #cloud .row .solid {
  flex: 1;
}
.profile #cloud .cloud-row > div {
  min-width: 0;
}
.profile #cloud .cloud-row a {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.profile .cloud-row label {
  flex: none;
}
.profile #cloud input {
  scroll-margin: 100px;
}
@media (max-width: 600px) {
  main.profilePage {
    padding: 16px 12px 105px;
  }
  .profile section {
    padding: 14px;
  }
  .profile #cloud .solid.sync-toggle,
  .profile .import-ticket {
    font-size: 14px;
    padding: 10px 6px;
  }
  .profile .about-panel button {
    padding-inline: 6px;
  }
  .profile #cloud input:not([type="checkbox"]) {
    font-size: 16px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .profile details[open] > :not(summary) {
    animation: enter 0.24s ease-out;
  }
  .profile .cloud-row {
    animation: enter 0.28s ease-out;
  }
  .profile .setting-row {
    transition:
      background-color 0.15s,
      transform 0.12s;
  }
}
.profile .sync-toggle.solid::before {
  display: none;
}
.profile #cloud fieldset > .row {
  display: flex;
  width: 100%;
}
.profile #cloud .sync-toggle:not(.solid) {
  margin-top: 12px;
}
.profile .theme-tabs + p {
  margin: 6px 0 0;
  font-size: 13px;
}
.profile .data-panel .manage summary {
  padding-left: 12px;
}
</style>
