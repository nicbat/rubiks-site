<script>
  import { getContext } from "svelte";
  import Button from "../lib/components/ui/button/button.svelte";
  import { icon } from "../icons.js";
  import { activeTheme } from "../theme.js";
  const actions = getContext("actions");
  const dark = $derived(activeTheme() === "dark");
</script>

<!-- A two-position slide switch for the theme on show. It sets Light or Dark
     outright; Settings keeps the System choice. The cap carries a sun by
     day and a moon by night. -->
<Button
  class="theme-switch"
  role="switch"
  aria-checked={dark ? "true" : "false"}
  aria-label="Dark mode"
  title="Dark mode"
  onclick={() => actions?.setThemePreference(dark ? "light" : "dark")}
  ><span class="theme-switch-track"
    ><span class="theme-switch-cap"
      >{@html icon("sun")}{@html icon("moon")}</span
    ></span
  ></Button
>
