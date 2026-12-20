# Standard Red Notes

## iOS & Android App

Standard Red Notes is a self-hosted, end-to-end encrypted notes app based on [Standard Notes](https://standardnotes.com).

Check the [Standard Red Notes releases](https://github.com/supermarsx/standard-red-notes/releases) for available builds.

## The Code

The React Native app keeps the original `StandardNotes` module name and Xcode schemes for build compatibility.

### Building from source

1. Setup your environment according to [official docs](https://reactnative.dev/docs/environment-setup) and be sure you can run an example React Native project.
2. If you would like to build the Android app, you'll need to install the Android NDK. We use native code from the Libsodium encryption library to achieve high performance. You can install the NDK inside of Android Studio. You'll need to pick the version listed [here](https://github.com/standardnotes/react-native-sodium/blob/master/android/build.gradle#L47).
3. Install [yarn](https://yarnpkg.com/) if you haven't already.
4. Install project dependencies via:

```shell
yarn install && yarn install:pods
```

We have two flavors of the app:

- `dev` which runs connects to development syncing server. To run locally use `yarn ios-dev` or `yarn android-dev` for Android.
- `prod` which is the equivalent of our production application. To run local use `yarn ios-prod` or `yarn android-prod` for Android.

If you would like to run the application on your iOS device, you'll need to do so using Xcode.

## Contributing

Discuss proposed features in the [Standard Red Notes issue tracker](https://github.com/supermarsx/standard-red-notes/issues). For background on the original project, see the [Standard Notes Longevity Statement](https://standardnotes.com/longevity).
