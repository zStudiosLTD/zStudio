#!/bin/bash
PRODUCT_PATH=$1
# Sign the .pkg file
productsign --sign "Developer ID Installer: Yonathan Zohar (8U7MH9YFG4)" "$PRODUCT_PATH" "$PRODUCT_PATH"
