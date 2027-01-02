const { withAppBuildGradle } = require('expo/config-plugins');

const KEYS = ['FINANZPILOT_STORE_FILE', 'FINANZPILOT_STORE_PASSWORD', 'FINANZPILOT_KEY_ALIAS', 'FINANZPILOT_KEY_PASSWORD'];

/**
 * Signiert Release-Builds mit dem eigenen Schlüssel. Die vier Werte stehen in der
 * gradle.properties im Benutzerordner, nie im Repository. Fehlen sie, gilt wie bisher
 * der Debug-Schlüssel. So eine App nimmt kein Store an.
 */
module.exports = (config) =>
  withAppBuildGradle(config, (result) => {
    const { contents } = result.modResults;
    const signing = `signingConfigs {
        if (project.hasProperty('${KEYS[0]}')) {
            release {
                storeFile file(${KEYS[0]})
                storePassword ${KEYS[1]}
                keyAlias ${KEYS[2]}
                keyPassword ${KEYS[3]}
            }
        }`;
    const release = /(buildTypes \{[\s\S]*?\n {8}release \{[\s\S]*?signingConfig )signingConfigs\.debug/;
    if (!contents.includes('signingConfigs {') || !release.test(contents)) {
      throw new Error('with-release-signing passt nicht mehr zur build.gradle von Expo.');
    }
    result.modResults.contents = contents
      .replace(release, `$1(project.hasProperty('${KEYS[0]}') ? signingConfigs.release : signingConfigs.debug)`)
      .replace('signingConfigs {', signing);
    return result;
  });
