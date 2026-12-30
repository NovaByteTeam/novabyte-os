import files from 'nova:files';
import share from 'nova:share';

document.getElementById('out').textContent =
  `files.open: ${typeof files.open}\nshare: ${typeof share}`;
