// Plaid requires Link to be loaded from its own address, so it is fetched only when someone connects a bank.
const SCRIPT = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
let loading = null;

function load() {
  if (window.Plaid) return Promise.resolve(window.Plaid);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.onload = () => resolve(window.Plaid);
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error('Couldn’t load Plaid. Check your connection or content blocker and try again.'));
    };
    document.head.append(script);
  });
  return loading;
}

/** Opens Plaid Link. Resolves with the result, or null if the person closed it. */
export async function openLink(token) {
  const Plaid = await load();
  return new Promise((resolve, reject) => {
    const link = Plaid.create({
      token,
      onSuccess: (publicToken, metadata) => {
        resolve({ publicToken, institutionName: metadata?.institution?.name });
        link.destroy();
      },
      onExit: (error) => {
        if (error) reject(new Error(error.display_message || 'The bank connection didn’t finish. Try again.'));
        else resolve(null);
        link.destroy();
      },
    });
    link.open();
  });
}
