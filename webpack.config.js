const path = require('path');

module.exports = (env, argv) => {
    const isProd = argv.mode === 'production';

    return {
        mode: argv.mode || 'development',
        entry: './src/renderer/renderer.ts',
        output: {
            filename: 'renderer.js',
            path: path.resolve(__dirname, 'bin'),
            ...(isProd ? {} : { sourceMapFilename: '[file].map' }),
        },
        resolve: {
            extensions: ['.ts', '.js'],
        },
        devtool: isProd ? false : 'source-map',
        module: {
            rules: [
                {
                    test: /\.ts$/,
                    use: 'ts-loader',
                    exclude: /node_modules/,
                },
                ...(isProd ? [] : [{
                    enforce: 'pre',
                    test: /\.js$/,
                    loader: 'source-map-loader',
                }]),
            ],
        },
    };
};
