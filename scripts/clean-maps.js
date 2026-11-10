#!/usr/bin/env node
// Deletes all .js.map files from bin/ that may have been left over from a
// development build. Run this after a production tsc/webpack pass.
const fs = require('fs');
const path = require('path');

function deleteMapFiles(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            deleteMapFiles(full);
        } else if (entry.name.endsWith('.map')) {
            fs.unlinkSync(full);
            console.log('Removed', full);
        }
    }
}

deleteMapFiles(path.join(__dirname, '..', 'bin'));
